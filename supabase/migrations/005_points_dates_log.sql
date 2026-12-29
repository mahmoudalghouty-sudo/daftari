-- 1) المصروف بتاريخ قديم ما بينقص من درج اليوم إذا كان قبل آخر تسكير
CREATE OR REPLACE FUNCTION public.drawer_status(p_shop uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
 SET "TimeZone" TO 'Asia/Gaza'
AS $function$
declare lc drawer_closes; v_since timestamptz; v_open numeric := 0;
  cs numeric; ts numeric; ds numeric; inv int; dc numeric; ex numeric; sp numeric; rc numeric; dep numeric; crf numeric;
begin
  if not public.is_member(p_shop) then raise exception 'مش مسموح'; end if;
  select * into lc from drawer_closes where shop_id = p_shop order by closed_at desc limit 1;
  if found then v_since := lc.closed_at; v_open := lc.left_amount;
  else v_since := date_trunc('day', now()); end if;
  select coalesce(sum(total - credit_used) filter (where method='cash'),0), coalesce(sum(total - credit_used) filter (where method='transfer'),0), coalesce(sum(total - credit_used) filter (where method='debt'),0), count(*)
    into cs, ts, ds, inv from sales where shop_id = p_shop and voided_at is null and created_at > v_since;
  select coalesce(sum(amount),0) into dc from debt_moves where shop_id = p_shop and kind = 'pay' and coalesce(method,'cash') = 'cash' and created_at > v_since;
  select coalesce(sum(amount),0) into ex from expenses where shop_id = p_shop and method = 'cash' and created_at > v_since
    -- مصروف بتاريخ قديم: إذا كان قبل آخر تسكير فمصاريه طلعت من درج هداك اليوم، مش من هاد
    and (spent_on > (v_since at time zone 'Asia/Gaza')::date or spent_on >= (created_at at time zone 'Asia/Gaza')::date);
  select coalesce(sum(amount),0) into sp from supplier_moves where shop_id = p_shop and kind = 'pay' and method = 'cash' and expense_id is null and created_at > v_since;
  select coalesce(sum(r.total - r.to_credit - r.to_exchange),0) into rc from sale_returns r join sales s on s.id = r.sale_id where r.shop_id = p_shop and s.method = 'cash' and r.created_at > v_since;
  select coalesce(sum(amount) filter (where kind = 'add'),0), coalesce(sum(amount) filter (where kind = 'refund'),0) into dep, crf
    from credit_moves where shop_id = p_shop and method = 'cash' and created_at > v_since;
  -- زبون إله رصيد (دفع زيادة أو رجّع بضاعة) ورجّعناله مصاريه كاش: طلعت من الدرج
  crf := crf + (select coalesce(sum(amount),0) from debt_moves where shop_id = p_shop and kind = 'take' and method = 'cash' and sale_id is null and created_at > v_since);
  return jsonb_build_object('since', v_since, 'closed_before', lc.id is not null, 'opening', v_open,
    'cash_sales', cs, 'transfer_sales', ts, 'debt_sales', ds, 'invoices', inv,
    'debt_cash', dc, 'expenses_cash', ex, 'supplier_cash', sp, 'returns_cash', rc,
    'deposits_cash', dep, 'credit_refunds_cash', crf,
    'expected', round(v_open + cs + dc + dep - ex - sp - rc - crf, 2));
end $function$;

-- 2) بيعة بنقاط الزبون: النقاط بتنزل خصم على نفس الفاتورة، وإذا انلغت الفاتورة بترجع لحالها
create or replace function public.make_sale_points(p_shop uuid, p_items jsonb, p_method text, p_points numeric, p_customer uuid, p_discount numeric default 0,
  p_account uuid default null, p_transfer_status text default 'confirmed', p_receipt_url text default null, p_cash_given numeric default null,
  p_client_id uuid default null, p_at timestamptz default null, p_seller uuid default null, p_gift boolean default false, p_credit numeric default 0)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare c customers; sh shops; m shop_members; v numeric; v_sale uuid; s sales;
begin
  select * into m from shop_members where shop_id = p_shop and user_id = auth.uid() and active;
  if not found then raise exception 'مش مسموح'; end if;
  -- نفس البيعة انبعتت مرتين (نت ضعيف): النقاط بتنخصم مرة وحدة بس
  if p_client_id is not null then
    select id into v_sale from sales where client_id = p_client_id and shop_id = p_shop;
    if found then return v_sale; end if;
  end if;
  select * into sh from shops where id = p_shop for update;
  if p_client_id is not null then
    select id into v_sale from sales where client_id = p_client_id and shop_id = p_shop;
    if found then return v_sale; end if;
  end if;
  if not sh.loyalty_on or sh.loyalty_value <= 0 then raise exception 'نقاط الزباين موقّفة'; end if;
  if not public.has_perm(p_shop, 'discount') then raise exception 'ما عندك صلاحية الخصم'; end if;
  select * into c from customers where id = p_customer and shop_id = p_shop for update;
  if not found then raise exception 'زبون مش موجود'; end if;
  if p_points is null or p_points <= 0 or p_points <> floor(p_points) or p_points > c.points then raise exception 'نقاط الزبون صارت %، ارجع وجرّب كمان مرة', c.points; end if;
  v := round(p_points * sh.loyalty_value, 2);
  v_sale := public.make_sale(p_shop, p_items, p_method, coalesce(p_discount, 0) + v, p_account, p_transfer_status, p_receipt_url, p_customer, p_cash_given, p_client_id, p_at, p_seller, p_gift, p_credit);
  select * into s from sales where id = v_sale;
  -- لو السعر تغيّر والفاتورة صارت أقل من قيمة النقاط، ما منضيّع نقاط الزبون
  if s.discount - s.offer_discount < coalesce(p_discount, 0) + v then raise exception 'الفاتورة تغيّرت، ارجع وجرّب كمان مرة'; end if;
  update customers set points = points - p_points where id = c.id;
  insert into loyalty_moves (shop_id, customer_id, sale_id, points, note, member_id) values (p_shop, c.id, v_sale, -p_points, 'استعملهم بفاتورة ' || s.invoice_no, m.id);
  perform public.log_activity(p_shop, 'loyalty', 'استعمل نقاط ' || c.name || ' (' || trim(to_char(p_points, 'FM999990')) || ') بفاتورة ' || s.invoice_no, v);
  return v_sale;
end $function$;
revoke all on function public.make_sale_points(uuid, jsonb, text, numeric, uuid, numeric, uuid, text, text, numeric, uuid, timestamptz, uuid, boolean, numeric) from public, anon;
grant execute on function public.make_sale_points(uuid, jsonb, text, numeric, uuid, numeric, uuid, text, text, numeric, uuid, timestamptz, uuid, boolean, numeric) to authenticated, service_role;

-- 3) سجل العمليات: دفعات الديون، الدين اليدوي، المصاري اللي بترجع للزبون، ومسح الحركات
create or replace function public.trg_debt_activity() returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare d debt_moves; n text; how text;
begin
  if auth.uid() is null then return null; end if;
  if tg_op = 'DELETE' then d := old; else d := new; end if;
  if d.sale_id is not null then return null; end if; -- هاي من فاتورة، الفاتورة مسجّلة لحالها
  select name into n from customers where id = d.customer_id;
  if n is null then return null; end if;
  how := case d.method when 'cash' then ' كاش' when 'transfer' then ' تحويل' else '' end;
  perform public.log_activity(d.shop_id, 'debt', case
    when tg_op = 'DELETE' then 'مسح حركة من حساب ' || n || case when d.kind = 'pay' then ' (دفعة)' else ' (دين)' end
    when d.kind = 'pay' then 'دفعة دين من ' || n || how
    when d.method is not null then 'رجّع مصاري لـ ' || n || how
    else 'دين على ' || n end, d.amount);
  return null;
end $function$;
revoke all on function public.trg_debt_activity() from public, anon, authenticated;
drop trigger if exists act_debts on public.debt_moves;
create trigger act_debts after insert or delete on public.debt_moves for each row execute function public.trg_debt_activity();
