-- الدفعة المقسومة: جزء بطريقة والباقي بطريقة تانية بنفس الفاتورة.
-- split_method/split_amount = الجزء الأول اللي انكتب مبلغه، وmethod = الباقي.
-- المرتجع من فاتورة مقسومة بينزل من الدين أول، وبعدين تحويل، وبعدين كاش (sale_returns.back).

alter table public.sales add column if not exists split_method text check (split_method in ('transfer','cash','debt'));
alter table public.sales add column if not exists split_amount numeric(12,2) not null default 0 check (split_amount >= 0);
alter table public.sale_returns add column if not exists back jsonb;

-- كل فاتورة مفرودة حسب طريقة الدفع
create or replace function public.sale_parts(p_shop uuid)
 returns table(sale_id uuid, method text, amount numeric, transfer_status text, created_at timestamptz)
 language sql stable set search_path to 'public' as $$
  select id, method, total - credit_used - split_amount, transfer_status, created_at from sales where shop_id = p_shop and voided_at is null
  union all
  select id, split_method, split_amount, transfer_status, created_at from sales where shop_id = p_shop and voided_at is null and split_amount > 0
$$;
create or replace function public.return_parts(p_shop uuid)
 returns table(return_id uuid, method text, amount numeric, created_at timestamptz)
 language sql stable set search_path to 'public' as $$
  select r.id, s.method, r.total - r.to_credit - r.to_exchange, r.created_at from sale_returns r join sales s on s.id = r.sale_id where r.shop_id = p_shop and r.back is null
  union all
  select r.id, b.key, b.value::numeric, r.created_at from sale_returns r cross join lateral jsonb_each_text(r.back) b where r.shop_id = p_shop and r.back is not null
$$;

-- بيوزّع المبلغ الراجع من فاتورة مقسومة: دين، تحويل، كاش. وبينزّل حصة الدين من حساب الزبون
create or replace function public.split_back(p_ret uuid, p_amount numeric)
 returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare s sales; m text; part numeric; was numeric; a numeric; rest numeric := p_amount; b jsonb := '{}'; lastm text;
begin
  select sl.* into s from sales sl join sale_returns rt on rt.sale_id = sl.id where rt.id = p_ret;
  if s.split_method is null then return null; end if;
  foreach m in array array['debt','transfer','cash'] loop
    part := case when s.method = m then s.total - s.credit_used - s.split_amount when s.split_method = m then s.split_amount else 0 end;
    if part <= 0 then continue; end if;
    if m <> 'debt' then lastm := m; end if;
    select coalesce(sum((back->>m)::numeric), 0) into was from sale_returns where sale_id = s.id and id <> p_ret and back ? m;
    a := least(rest, greatest(part - was, 0));
    if a > 0 then b := b || jsonb_build_object(m, a); rest := rest - a; end if;
  end loop;
  if rest > 0 and lastm is not null then b := b || jsonb_build_object(lastm, coalesce((b->>lastm)::numeric, 0) + rest); end if;
  update sale_returns set back = b where id = p_ret;
  if coalesce((b->>'debt')::numeric, 0) > 0 and s.customer_id is not null then
    insert into debt_moves (shop_id, customer_id, kind, amount, sale_id, note)
      values (s.shop_id, s.customer_id, 'return', (b->>'debt')::numeric, s.id, 'إرجاع من فاتورة ' || s.invoice_no);
  end if;
  return b;
end $$;

CREATE OR REPLACE FUNCTION public.make_sale(p_shop uuid, p_items jsonb, p_method text, p_discount numeric DEFAULT 0, p_account uuid DEFAULT NULL::uuid, p_transfer_status text DEFAULT 'confirmed'::text, p_receipt_url text DEFAULT NULL::text, p_customer uuid DEFAULT NULL::uuid, p_cash_given numeric DEFAULT NULL::numeric, p_client_id uuid DEFAULT NULL::uuid, p_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_seller uuid DEFAULT NULL::uuid, p_gift boolean DEFAULT false, p_credit numeric DEFAULT 0)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET "TimeZone" TO 'Asia/Gaza'
AS $function$
declare
  v_member public.shop_members; v_shop public.shops; v_sale uuid; v_no int;
  v_sub numeric := 0; v_total numeric; it jsonb; p public.products; q numeric; v public.product_variants; u text; uq numeric; up numeric; base numeric; nm text; v_at timestamptz;
  v_lines jsonb := '[]'::jsonb; v_off jsonb; v_offer numeric := 0; v_manual numeric := 0;
  v_trusted boolean := coalesce(current_setting('daftari.trusted', true), '') = '1';
  v_x numeric := nullif(coalesce(current_setting('daftari.xcredit', true), ''), '')::numeric;
  v_credit numeric := 0; v_bal numeric;
  v_split text := nullif(coalesce(current_setting('daftari.split', true), ''), '');
  v_sm text := split_part(v_split, ':', 1); v_sa numeric := coalesce(round(nullif(split_part(v_split, ':', 2), '')::numeric, 2), 0); v_debt numeric;
begin
  select * into v_member from public.shop_members where shop_id = p_shop and user_id = auth.uid() and active;
  if not found then raise exception 'مش مسموح'; end if;
  if p_client_id is not null then
    select id into v_sale from public.sales where client_id = p_client_id and shop_id = p_shop;
    if found then return v_sale; end if;
  end if;
  v_at := least(greatest(coalesce(p_at, now()), now() - interval '30 days'), now());
  select * into v_shop from public.shops where id = p_shop for update;
  if v_shop.status = 'off' then raise exception 'الحساب موقّف، تواصل مع إدارة دفتري'; end if;
  if p_discount > 0 and not public.has_perm(p_shop, 'discount') then raise exception 'ما عندك صلاحية الخصم'; end if;
  if v_sm is not null and (v_sm not in ('transfer','cash','debt') or v_sm = p_method or v_sa <= 0) then raise exception 'قسمة الدفع مش مزبوطة'; end if;
  if (p_method = 'debt' or v_sm = 'debt') and (p_customer is null or not public.has_perm(p_shop, 'debt')) then
    raise exception 'ما عندك صلاحية الدين أو ما اخترت زبون';
  end if;
  if coalesce(p_credit, 0) > 0 and p_customer is null then raise exception 'اختار الزبون اللي بدك تستخدم رصيده'; end if;
  if p_seller is not null and not exists (select 1 from sellers where id = p_seller and shop_id = p_shop) then raise exception 'البيّاع مش موجود'; end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then raise exception 'الفاتورة فاضية'; end if;

  v_no := v_shop.next_invoice;
  perform set_config('daftari.invoice', '1', true);
  update public.shops set next_invoice = next_invoice + 1 where id = p_shop;
  perform set_config('daftari.invoice', '', true);

  insert into public.sales (shop_id, invoice_no, member_id, subtotal, discount, total, method,
      account_id, transfer_status, receipt_url, customer_id, cash_given, client_id, created_at, seller_id, gift, split_method)
    values (p_shop, v_no, v_member.id, 0, coalesce(p_discount, 0), 0, p_method,
      p_account, case when p_method = 'transfer' or v_sm = 'transfer' then p_transfer_status end, p_receipt_url,
      p_customer, p_cash_given, p_client_id, v_at, p_seller, coalesce(p_gift, false), v_sm)
    returning id into v_sale;

  for it in select * from jsonb_array_elements(p_items) loop
    q := (it->>'qty')::numeric;
    if it->>'product_id' is null and it ? 'price' then
      up := round((it->>'price')::numeric, 2);
      if q is null or q <= 0 or up is null or up <= 0 then raise exception 'اكتب سعر الصنف'; end if;
      nm := coalesce(nullif(left(trim(it->>'name'), 80), ''), 'صنف بسعر حر');
      insert into public.sale_items (sale_id, shop_id, product_id, variant_id, name, qty, price, cost, unit, unit_qty, unit_price)
        values (v_sale, p_shop, null, null, nm, q, up, 0, 'piece', q, up);
      v_sub := v_sub + round(q * up, 2);
      continue;
    end if;
    u := coalesce(it->>'unit', 'piece');
    select * into p from public.products where id = (it->>'product_id')::uuid and shop_id = p_shop for update;
    if not found or q is null or q <= 0 then raise exception 'صنف مش موجود'; end if;
    nm := p.name; v := null;
    if p.has_variants then
      select * into v from public.product_variants where id = (it->>'variant_id')::uuid and product_id = p.id for update;
      if not found then raise exception 'اختار المقاس لـ "%"', p.name; end if;
      nm := p.name || ' - ' || v.name;
    end if;
    if u = 'pack' then
      if p.pack_size is null then raise exception '"%" ما إله كرتونة', p.name; end if;
      uq := q; base := q * p.pack_size;
      up := coalesce(p.pack_price, p.pack_size * p.sell_price);
      nm := nm || ' (كرتونة ' || trim(to_char(p.pack_size, 'FM999999990.###')) || ')';
    else
      u := case when p.sell_by = 'weight' then 'weight' else 'piece' end;
      uq := q; base := q;
      up := case when v_trusted and it ? 'unit_price' then (it->>'unit_price')::numeric else public.eff_price(p, v) end;
    end if;
    insert into public.sale_items (sale_id, shop_id, product_id, variant_id, name, qty, price, cost, unit, unit_qty, unit_price)
      values (v_sale, p_shop, p.id, v.id, nm, base, coalesce(round(round(uq * up, 2) / nullif(round(base, 3), 0), 4), up), p.buy_price, u, uq, up);
    if v.id is not null then
      update public.product_variants set qty = qty - base where id = v.id;
    else
      update public.products set qty = qty - base where id = p.id;
    end if;
    v_sub := v_sub + round(uq * up, 2);
    v_lines := v_lines || jsonb_build_object('product_id', p.id, 'category_id', p.category_id, 'qty', uq, 'price', up, 'unit', u);
  end loop;

  v_off := case when v_trusted then '{}'::jsonb else public.offer_savings(p_shop, v_lines) end;
  v_offer := least(coalesce((v_off->>'total')::numeric, 0), v_sub);
  v_manual := least(coalesce(p_discount, 0), v_sub - v_offer);
  v_total := greatest(v_sub - v_offer - v_manual, 0);

  if v_x is not null then
    v_credit := least(v_x, v_total);
  elsif coalesce(p_credit, 0) > 0 then
    select coalesce(balance, 0) into v_bal from customer_credits where customer_id = p_customer and shop_id = p_shop;
    v_credit := least(round(p_credit, 2), v_total);
    if coalesce(v_bal, 0) < v_credit then raise exception 'رصيد الزبون % بس', coalesce(v_bal, 0); end if;
    insert into credit_moves (shop_id, customer_id, kind, amount, sale_id, member_id, reservation_id, note)
      values (p_shop, p_customer, 'use', v_credit, v_sale, v_member.id, nullif(current_setting('daftari.reservation', true), '')::uuid, 'شرية فاتورة ' || v_no);
  end if;

  update public.sales set subtotal = v_sub, discount = v_offer + v_manual, offer_discount = v_offer,
    offers = case when v_offer > 0 then v_off->'applied' end, total = v_total, credit_used = coalesce(v_credit, 0), split_amount = v_sa where id = v_sale;
  if v_sm is not null and v_sa >= v_total - v_credit then raise exception 'المبلغ اللي دفعه لازم يكون أقل من المجموع'; end if;
  v_debt := case when p_method = 'debt' then v_total - v_credit - v_sa when v_sm = 'debt' then v_sa else 0 end;
  if v_debt > 0 then
    insert into public.debt_moves (shop_id, customer_id, kind, amount, sale_id, created_at)
      values (p_shop, p_customer, 'take', v_debt, v_sale, v_at);
  end if;
  insert into public.shop_days (shop_id, day) values (p_shop, (v_at at time zone 'Asia/Gaza')::date) on conflict do nothing;
  return v_sale;
end $function$;


create or replace function public.make_sale_split(p_shop uuid, p_items jsonb, p_method text, p_split_method text, p_split_amount numeric, p_discount numeric default 0, p_account uuid default null, p_transfer_status text default 'confirmed', p_receipt_url text default null, p_customer uuid default null, p_cash_given numeric default null, p_client_id uuid default null, p_at timestamptz default null, p_seller uuid default null, p_gift boolean default false, p_credit numeric default 0, p_points numeric default 0)
 returns uuid language plpgsql security definer set search_path to 'public' as $$
declare v uuid;
begin
  if p_split_method is null or p_split_amount is null or p_split_amount <= 0 then raise exception 'اكتب قديش دفع'; end if;
  perform set_config('daftari.split', p_split_method || ':' || p_split_amount, true);
  if coalesce(p_points, 0) > 0 then
    v := public.make_sale_points(p_shop, p_items, p_method, p_points, p_customer, p_discount, p_account, p_transfer_status, p_receipt_url, p_cash_given, p_client_id, p_at, p_seller, p_gift, p_credit);
  else
    v := public.make_sale(p_shop, p_items, p_method, p_discount, p_account, p_transfer_status, p_receipt_url, p_customer, p_cash_given, p_client_id, p_at, p_seller, p_gift, p_credit);
  end if;
  perform set_config('daftari.split', '', true);
  return v;
end $$;

CREATE OR REPLACE FUNCTION public.today_summary(p_shop uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
 SET "TimeZone" TO 'Asia/Gaza'
AS $function$
declare v_day date := current_date; r jsonb; ret record; dep numeric;
begin
  if not public.is_member(p_shop) then raise exception 'مش مسموح'; end if;
  select coalesce(sum(rt.total), 0) total,
         coalesce((select sum(p.amount) from return_parts(p_shop) p where p.method = 'cash' and p.created_at::date = v_day), 0) cash,
         coalesce((select sum(p.amount) from return_parts(p_shop) p where p.method = 'transfer' and p.created_at::date = v_day), 0) transfer,
         coalesce((select sum(p.amount) from return_parts(p_shop) p where p.method = 'debt' and p.created_at::date = v_day), 0) debt,
         coalesce(sum(rt.to_credit + rt.to_exchange) filter (where s.method <> 'debt'), 0) credit,
         count(*) n,
         coalesce((select sum(ri.qty * (ri.price - ri.cost)) from sale_return_items ri join sale_returns r2 on r2.id = ri.return_id
                   where r2.shop_id = p_shop and r2.created_at::date = v_day), 0) profit
    into ret
    from sale_returns rt join sales s on s.id = rt.sale_id where rt.shop_id = p_shop and rt.created_at::date = v_day;
  select coalesce(sum(amount) filter (where kind = 'add'), 0) - coalesce(sum(amount) filter (where kind = 'refund'), 0) into dep
    from credit_moves where shop_id = p_shop and method is not null and reservation_id is not null and created_at::date = v_day;
  select jsonb_build_object(
    'sales', coalesce(sum(s.total), 0) - ret.total,
    'transfer', coalesce((select sum(p.amount) from sale_parts(p_shop) p where p.method = 'transfer' and p.created_at::date = v_day), 0) - ret.transfer,
    'cash', coalesce((select sum(p.amount) from sale_parts(p_shop) p where p.method = 'cash' and p.created_at::date = v_day), 0) - ret.cash,
    'debt', coalesce((select sum(p.amount) from sale_parts(p_shop) p where p.method = 'debt' and p.created_at::date = v_day), 0) - ret.debt,
    'credit', coalesce(sum(s.credit_used), 0) - ret.credit,
    'returns', ret.total,
    'exchanges', ret.n,
    'deposits', dep,
    'pieces', coalesce((select sum(i.qty) from sale_items i join sales s3 on s3.id = i.sale_id where s3.shop_id = p_shop and s3.voided_at is null and s3.created_at::date = v_day and i.unit <> 'weight'), 0),
    'pending', coalesce((select sum(p.amount) from sale_parts(p_shop) p where p.method = 'transfer' and p.transfer_status = 'pending'), 0),
    'invoices', count(*),
    'profit', case when public.has_perm(p_shop, 'reports') then coalesce((
        select sum(i.qty * (i.price - i.cost)) from sale_items i join sales s2 on s2.id = i.sale_id
        where s2.shop_id = p_shop and s2.voided_at is null and s2.created_at::date = v_day), 0)
        - coalesce(sum(s.discount), 0) - ret.profit end,
    'expenses', case when public.has_perm(p_shop, 'reports') then coalesce((
        select sum(amount) from expenses where shop_id = p_shop and spent_on = v_day), 0) end
  ) into r
  from sales s where s.shop_id = p_shop and s.voided_at is null and s.created_at::date = v_day;
  return r;
end $function$;

CREATE OR REPLACE FUNCTION public.drawer_status(p_shop uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
 SET "TimeZone" TO 'Asia/Gaza'
AS $function$
declare lc drawer_closes; v_since timestamptz; v_open numeric := 0;
  cs numeric; ts numeric; ds numeric; inv int; dc numeric; ex numeric; sp numeric; rc numeric; dep numeric; crf numeric; sr numeric;
begin
  if not public.is_member(p_shop) then raise exception 'مش مسموح'; end if;
  select * into lc from drawer_closes where shop_id = p_shop order by closed_at desc limit 1;
  if found then v_since := lc.closed_at; v_open := lc.left_amount;
  else v_since := date_trunc('day', now()); end if;
  select coalesce(sum(amount) filter (where method='cash'),0), coalesce(sum(amount) filter (where method='transfer'),0), coalesce(sum(amount) filter (where method='debt'),0), count(distinct sale_id)
    into cs, ts, ds, inv from sale_parts(p_shop) where created_at > v_since;
  select coalesce(sum(amount),0) into dc from debt_moves where shop_id = p_shop and kind = 'pay' and coalesce(method,'cash') = 'cash' and created_at > v_since;
  select coalesce(sum(amount),0) into ex from expenses where shop_id = p_shop and method = 'cash' and created_at > v_since
    -- مصروف بتاريخ قديم: إذا كان قبل آخر تسكير فمصاريه طلعت من درج هداك اليوم، مش من هاد
    and (spent_on > (v_since at time zone 'Asia/Gaza')::date or spent_on >= (created_at at time zone 'Asia/Gaza')::date);
  select coalesce(sum(amount),0) into sp from supplier_moves where shop_id = p_shop and kind = 'pay' and method = 'cash' and expense_id is null and created_at > v_since;
  select coalesce(sum(amount),0) into rc from return_parts(p_shop) where method = 'cash' and created_at > v_since;
  select coalesce(sum(amount) filter (where kind = 'add'),0), coalesce(sum(amount) filter (where kind = 'refund'),0) into dep, crf
    from credit_moves where shop_id = p_shop and method = 'cash' and created_at > v_since;
  -- زبون إله رصيد (دفع زيادة أو رجّع بضاعة) ورجّعناله مصاريه كاش: طلعت من الدرج
  crf := crf + (select coalesce(sum(amount),0) from debt_moves where shop_id = p_shop and kind = 'take' and method = 'cash' and sale_id is null and created_at > v_since);
  -- بضاعة رجعت للمورد وأعطانا حقها كاش: دخلت على الدرج
  select coalesce(-sum(value),0) into sr from stock_moves where shop_id = p_shop and kind = 'supplier_return' and refund_method = 'cash' and created_at > v_since;
  return jsonb_build_object('since', v_since, 'closed_before', lc.id is not null, 'opening', v_open,
    'cash_sales', cs, 'transfer_sales', ts, 'debt_sales', ds, 'invoices', inv,
    'debt_cash', dc, 'expenses_cash', ex, 'supplier_cash', sp, 'returns_cash', rc,
    'deposits_cash', dep, 'credit_refunds_cash', crf, 'supplier_refund_cash', sr,
    'expected', round(v_open + cs + dc + dep + sr - ex - sp - rc - crf, 2));
end $function$;

CREATE OR REPLACE FUNCTION public.shop_report(p_shop uuid, p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
 SET "TimeZone" TO 'Asia/Gaza'
AS $function$
declare r jsonb; f timestamptz := p_from::timestamptz; t timestamptz := (p_to + 1)::timestamptz;
  gross numeric; disc numeric; ret_total numeric; ret_profit numeric; items_profit numeric; exp numeric; n int;
begin
  if not public.has_perm(p_shop, 'reports') then raise exception 'ما عندك صلاحية تشوف التقارير'; end if;
  select coalesce(sum(total),0), coalesce(sum(discount),0), count(*) into gross, disc, n from sales where shop_id = p_shop and voided_at is null and created_at >= f and created_at < t;
  select coalesce(sum(i.qty * (i.price - i.cost)),0) into items_profit from sale_items i join sales s on s.id = i.sale_id where s.shop_id = p_shop and s.voided_at is null and s.created_at >= f and s.created_at < t;
  select coalesce(sum(total),0) into ret_total from sale_returns where shop_id = p_shop and created_at >= f and created_at < t;
  select coalesce(sum(ri.qty * (ri.price - ri.cost)),0) into ret_profit from sale_return_items ri join sale_returns r2 on r2.id = ri.return_id where r2.shop_id = p_shop and r2.created_at >= f and r2.created_at < t;
  select coalesce(sum(amount),0) into exp from expenses where shop_id = p_shop and spent_on >= p_from and spent_on <= p_to;
  r := jsonb_build_object(
    'sales', gross - ret_total, 'invoices', n, 'avg', case when n > 0 then round((gross - ret_total) / n, 2) else 0 end,
    'discount', disc, 'returns', ret_total,
    'profit', items_profit - disc - ret_profit, 'expenses', exp, 'net', items_profit - disc - ret_profit - exp,
    'methods', (select coalesce(jsonb_object_agg(method, v), '{}') from (
        select m.method, sum(m.v) v from (
          select method, amount v from sale_parts(p_shop) where created_at >= f and created_at < t
          union all
          select 'credit', credit_used from sales where shop_id = p_shop and voided_at is null and credit_used > 0 and created_at >= f and created_at < t
          union all
          select 'credit', -(r.to_credit + r.to_exchange) from sale_returns r where r.shop_id = p_shop and (r.to_credit + r.to_exchange) > 0 and r.created_at >= f and r.created_at < t
          union all
          select method, -amount from return_parts(p_shop) where created_at >= f and created_at < t
        ) m group by m.method having sum(m.v) <> 0) x),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'sales', v) order by d), '[]') from (
        select created_at::date d, sum(total) v from sales where shop_id = p_shop and voided_at is null and created_at >= f and created_at < t group by 1) x),
    'top', (select coalesce(jsonb_agg(x order by x.sales desc), '[]') from (
        select name, sum(qty) qty, round(sum(sales), 2) sales, round(sum(profit), 2) profit, bool_or(w) weight from (
          select i.name, i.qty, i.qty * i.price * (case when s.subtotal > 0 then (s.subtotal - s.discount) / s.subtotal else 1 end) sales, i.qty * (i.price * (case when s.subtotal > 0 then (s.subtotal - s.discount) / s.subtotal else 1 end) - i.cost) profit, i.unit = 'weight' w
          from sale_items i join sales s on s.id = i.sale_id where s.shop_id = p_shop and s.voided_at is null and s.created_at >= f and s.created_at < t
          union all
          select ri.name, -ri.qty, -ri.qty * ri.price, -ri.qty * (ri.price - ri.cost), false
          from sale_return_items ri join sale_returns r on r.id = ri.return_id where r.shop_id = p_shop and r.created_at >= f and r.created_at < t
        ) z group by name having sum(qty) > 0 order by 3 desc limit 10) x),
    'expense_kinds', (select coalesce(jsonb_object_agg(kind, v), '{}') from (select kind, sum(amount) v from expenses where shop_id = p_shop and spent_on >= p_from and spent_on <= p_to group by kind) x),
    'debts_out', (select coalesce(sum(balance), 0) from customer_balances where shop_id = p_shop and balance > 0),
    'collected', (select coalesce(sum(amount), 0) from debt_moves where shop_id = p_shop and kind = 'pay' and created_at >= f and created_at < t)
  );
  return r;
end $function$;

CREATE OR REPLACE FUNCTION public.sales_summary(p_shop uuid, p_from timestamp with time zone, p_to timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r jsonb; v_ret numeric;
begin
  if not public.is_member(p_shop) then raise exception 'مش مسموح'; end if;
  select coalesce(sum(total), 0) into v_ret from sale_returns where shop_id = p_shop and created_at >= p_from and created_at < p_to;
  select jsonb_build_object(
    'sales', coalesce(sum(total) filter (where voided_at is null), 0) - v_ret,
    'returns', v_ret,
    'invoices', count(*) filter (where voided_at is null),
    'pending', count(*) filter (where voided_at is null and transfer_status = 'pending'),
    'voided', count(*) filter (where voided_at is not null)
  ) into r from sales where shop_id = p_shop and created_at >= p_from and created_at < p_to;
  return r;
end $function$;

CREATE OR REPLACE FUNCTION public.confirm_transfer(p_sale uuid, p_account uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s public.sales; m public.shop_members;
begin
  select * into s from sales where id = p_sale for update;
  if not found then raise exception 'الفاتورة مش موجودة'; end if;
  select * into m from shop_members where shop_id = s.shop_id and user_id = auth.uid() and active;
  if not found then raise exception 'مش مسموح'; end if;
  if s.method <> 'transfer' and s.split_method is distinct from 'transfer' then raise exception 'هاي الفاتورة مش تحويل'; end if;
  if s.voided_at is not null then raise exception 'الفاتورة ملغية'; end if;
  if p_account is not null and not exists (select 1 from payment_accounts where id = p_account and shop_id = s.shop_id) then raise exception 'الحساب مش موجود'; end if;
  update sales set transfer_status = 'confirmed', confirmed_at = now(), confirmed_by = m.id, account_id = coalesce(p_account, account_id) where id = s.id;
end $function$;

CREATE OR REPLACE FUNCTION public.return_items(p_sale uuid, p_items jsonb, p_reason text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s public.sales; m public.shop_members; it jsonb; si public.sale_items; q numeric; done numeric;
  v_ret uuid; v_total numeric := 0; v_n int := 0;
begin
  select * into s from sales where id = p_sale for update;
  if not found then raise exception 'الفاتورة مش موجودة'; end if;
  select * into m from shop_members where shop_id = s.shop_id and user_id = auth.uid() and active;
  if not found then raise exception 'مش مسموح'; end if;
  if s.voided_at is not null then raise exception 'الفاتورة ملغية'; end if;
  if m.role <> 'owner' and not (s.member_id = m.id and s.created_at > now() - interval '15 minutes') then
    raise exception 'بس صاحب المحل بقدر يرجّع من هاي الفاتورة';
  end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then raise exception 'اختار شو بدك ترجّع'; end if;
  insert into sale_returns (shop_id, sale_id, member_id, reason) values (s.shop_id, s.id, m.id, nullif(trim(coalesce(p_reason,'')),'')) returning id into v_ret;
  for it in select * from jsonb_array_elements(p_items) loop
    q := (it->>'qty')::numeric;
    if q is null or q <= 0 then continue; end if;
    select * into si from sale_items where id = (it->>'sale_item_id')::uuid and sale_id = s.id;
    if not found then raise exception 'الصنف مش بهاي الفاتورة'; end if;
    select coalesce(sum(ri.qty), 0) into done from sale_return_items ri where ri.sale_item_id = si.id;
    if done + q > si.qty then raise exception 'ما بتقدر ترجّع من "%" أكتر من %', si.name, si.qty - done; end if;
    insert into sale_return_items (return_id, shop_id, sale_item_id, product_id, variant_id, name, qty, price, cost)
      values (v_ret, s.shop_id, si.id, si.product_id, si.variant_id, si.name, q, 0, si.cost);
    if si.variant_id is not null then update product_variants set qty = qty + q where id = si.variant_id and shop_id = s.shop_id;
    elsif si.product_id is not null then update products set qty = qty + q where id = si.product_id and shop_id = s.shop_id; end if;
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'اختار شو بدك ترجّع'; end if;
  v_total := public.settle_return(v_ret);
  if s.split_method is not null then
    perform public.split_back(v_ret, v_total);
  elsif s.method = 'debt' and s.customer_id is not null and v_total > 0 then
    insert into debt_moves (shop_id, customer_id, kind, amount, sale_id, note)
      values (s.shop_id, s.customer_id, 'return', v_total, s.id, 'إرجاع من فاتورة ' || s.invoice_no);
  end if;
  return v_ret;
end $function$;

CREATE OR REPLACE FUNCTION public.exchange_sale(p_sale uuid, p_return jsonb, p_new jsonb DEFAULT '[]'::jsonb, p_extra text DEFAULT 'money'::text, p_method text DEFAULT 'cash'::text, p_account uuid DEFAULT NULL::uuid, p_transfer_status text DEFAULT 'confirmed'::text, p_reason text DEFAULT NULL::text, p_seller uuid DEFAULT NULL::uuid, p_customer uuid DEFAULT NULL::uuid, p_cash_given numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET "TimeZone" TO 'Asia/Gaza'
AS $function$
declare s sales; m shop_members; sh shops; it jsonb; si sale_items; q numeric; done numeric; v_n int := 0;
  v_ret uuid; r_total numeric := 0; v_new uuid; used numeric := 0; left_amt numeric; v_cust uuid; v_new_total numeric := 0; v_no int; v_cut numeric := 0; v_back jsonb;
begin
  select * into s from sales where id = p_sale for update;
  if not found then raise exception 'الفاتورة مش موجودة'; end if;
  select * into m from shop_members where shop_id = s.shop_id and user_id = auth.uid() and active;
  if not found then raise exception 'مش مسموح'; end if;
  if s.voided_at is not null then raise exception 'الفاتورة ملغية'; end if;
  select * into sh from shops where id = s.shop_id;
  if m.role <> 'owner' and s.created_at < now() - make_interval(days => sh.exchange_days) then
    raise exception 'خلصت مدة التبديل (% أيام). بس صاحب المحل بقدر يبدّل', sh.exchange_days;
  end if;
  if jsonb_array_length(coalesce(p_return, '[]'::jsonb)) = 0 then raise exception 'اختار شو رجّع الزبون'; end if;
  v_cust := coalesce(s.customer_id, p_customer);
  if p_extra = 'credit' and v_cust is null then raise exception 'اختار الزبون عشان نحطله الرصيد'; end if;

  insert into sale_returns (shop_id, sale_id, member_id, reason) values (s.shop_id, s.id, m.id, nullif(trim(coalesce(p_reason,'')),'')) returning id into v_ret;
  for it in select * from jsonb_array_elements(p_return) loop
    q := (it->>'qty')::numeric;
    if q is null or q <= 0 then continue; end if;
    select * into si from sale_items where id = (it->>'sale_item_id')::uuid and sale_id = s.id;
    if not found then raise exception 'الصنف مش بهاي الفاتورة'; end if;
    select coalesce(sum(ri.qty), 0) into done from sale_return_items ri where ri.sale_item_id = si.id;
    if done + q > si.qty then raise exception 'ما بتقدر ترجّع من "%" أكتر من %', si.name, si.qty - done; end if;
    insert into sale_return_items (return_id, shop_id, sale_item_id, product_id, variant_id, name, qty, price, cost)
      values (v_ret, s.shop_id, si.id, si.product_id, si.variant_id, si.name, q, 0, si.cost);
    if si.variant_id is not null then update product_variants set qty = qty + q where id = si.variant_id and shop_id = s.shop_id;
    elsif si.product_id is not null then update products set qty = qty + q where id = si.product_id and shop_id = s.shop_id; end if;
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'اختار شو رجّع الزبون'; end if;
  r_total := public.settle_return(v_ret);
  -- فاتورة مقسومة وفيها دين: اللي رجع بينزل من دينها أول، والباقي بيروح للتبديل أو للزبون
  if s.split_method is not null and 'debt' in (s.method, s.split_method) and s.customer_id is not null then
    v_cut := least(r_total, greatest(case when s.method = 'debt' then s.total - s.credit_used - s.split_amount else s.split_amount end
      - (select coalesce(sum((back->>'debt')::numeric), 0) from sale_returns where sale_id = s.id and id <> v_ret), 0));
  end if;

  if s.method = 'debt' and s.split_method is null and s.customer_id is not null then
    -- فاتورة دين: المرتجع بينزل من الدين، والجديد بيندفع لحاله
    if r_total > 0 then
      insert into debt_moves (shop_id, customer_id, kind, amount, sale_id, note)
        values (s.shop_id, s.customer_id, 'return', r_total, s.id, 'تبديل من فاتورة ' || s.invoice_no);
    end if;
    if jsonb_array_length(coalesce(p_new, '[]'::jsonb)) > 0 then
      v_new := make_sale(s.shop_id, p_new, p_method, 0, p_account, p_transfer_status, null, v_cust, p_cash_given, null, null, p_seller, false, 0);
    end if;
    left_amt := 0;
  else
    if jsonb_array_length(coalesce(p_new, '[]'::jsonb)) > 0 then
      perform set_config('daftari.xcredit', (r_total - v_cut)::text, true);
      v_new := make_sale(s.shop_id, p_new, p_method, 0, p_account, p_transfer_status, null, v_cust, p_cash_given, null, null, p_seller, false, 0);
      perform set_config('daftari.xcredit', '', true);
      select credit_used, total into used, v_new_total from sales where id = v_new;
      update sales set exchange_return = v_ret where id = v_new;
    end if;
    left_amt := r_total - v_cut - used;
    update sale_returns set to_exchange = used, to_credit = case when p_extra = 'credit' then left_amt else 0 end where id = v_ret;
    if s.split_method is not null then v_back := public.split_back(v_ret, v_cut + case when p_extra = 'credit' then 0 else left_amt end); end if;
    if p_extra = 'credit' and left_amt > 0 then
      insert into credit_moves (shop_id, customer_id, kind, amount, return_id, member_id, note)
        values (s.shop_id, v_cust, 'add', left_amt, v_ret, m.id, 'رصيد من تبديل فاتورة ' || s.invoice_no);
    end if;
  end if;
  if v_new is not null then select invoice_no, total into v_no, v_new_total from sales where id = v_new; end if;
  return jsonb_build_object('return_id', v_ret, 'returned', r_total, 'sale_id', v_new, 'invoice_no', v_no, 'new_total', v_new_total,
    'used', used, 'debt_cut', v_cut, 'back', v_back, 'left', left_amt, 'to', case when left_amt > 0 then p_extra end,
    'pay', greatest(coalesce(v_new_total, 0) - used, 0));
end $function$;


revoke all on function public.sale_parts(uuid), public.return_parts(uuid), public.split_back(uuid, numeric) from public, anon, authenticated;
revoke all on function public.make_sale_split(uuid, jsonb, text, text, numeric, numeric, uuid, text, text, uuid, numeric, uuid, timestamptz, uuid, boolean, numeric, numeric) from public, anon;
grant execute on function public.make_sale_split(uuid, jsonb, text, text, numeric, numeric, uuid, text, text, uuid, numeric, uuid, timestamptz, uuid, boolean, numeric, numeric) to authenticated, service_role;
