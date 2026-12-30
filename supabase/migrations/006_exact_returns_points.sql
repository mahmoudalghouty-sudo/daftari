-- 1) الصنف المبيوع بالمبلغ (جبنة بـ10) بينحسب 10 بكل مكان، مش 10.01
-- 2) الإرجاع بيرجّع بالضبط اللي اندفع: لو رجعت الفاتورة كلها، مجموع المرتجع = المدفوع بالقرش
-- 3) لما يرجّع الزبون أغراض، نقاطه بتتعدّل: بتروح النقاط اللي أخدها عليها، وبترجعله اللي استعملها

create or replace function public.settle_return(p_ret uuid) returns numeric language plpgsql security definer set search_path to 'public' as $$
declare s sales; v_prev numeric; v_target numeric; v_sum numeric := 0; v_last uuid; r record; a numeric;
begin
  select sl.* into s from sales sl join sale_returns rt on rt.sale_id = sl.id where rt.id = p_ret;
  select coalesce(sum(total), 0) into v_prev from sale_returns where sale_id = s.id and id <> p_ret;
  -- حصة كل اللي رجع لحد هلأ من المدفوع، ناقص اللي رجّعناه قبل
  select greatest(round(coalesce(sum(round(coalesce(si.unit_qty * si.unit_price, si.qty * si.price), 2) * ri.qty / si.qty), 0) * case when s.subtotal > 0 then s.total / s.subtotal else 1 end, 2) - v_prev, 0)
    into v_target from sale_return_items ri join sale_returns rt on rt.id = ri.return_id join sale_items si on si.id = ri.sale_item_id where rt.sale_id = s.id;
  for r in select ri.id, ri.qty, round(coalesce(si.unit_qty * si.unit_price, si.qty * si.price), 2) * ri.qty / si.qty * case when s.subtotal > 0 then s.total / s.subtotal else 1 end amt,
      row_number() over (order by ri.id) = count(*) over () is_last
      from sale_return_items ri join sale_items si on si.id = ri.sale_item_id where ri.return_id = p_ret order by ri.id loop
    a := case when r.is_last then v_target - v_sum else least(round(r.amt, 2), v_target - v_sum) end;
    v_sum := v_sum + a;
    update sale_return_items set price = a / r.qty where id = r.id;
  end loop;
  update sale_returns set total = v_target where id = p_ret;
  return v_target;
end $$;
revoke all on function public.settle_return(uuid) from public, anon, authenticated;

create or replace function public.return_loyalty() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare s sales; v_ret numeric; f numeric; v_earn numeric; v_used numeric; v_have numeric; v_want numeric;
begin
  select * into s from sales where id = new.sale_id;
  if s.customer_id is null or s.voided_at is not null then return new; end if;
  select coalesce(sum(points) filter (where note like 'فاتورة %'), 0), coalesce(-sum(points) filter (where note like 'استعملهم بفاتورة %'), 0), coalesce(sum(points), 0)
    into v_earn, v_used, v_have from loyalty_moves where sale_id = s.id;
  if v_earn = 0 and v_used = 0 then return new; end if;
  select coalesce(sum(total), 0) into v_ret from sale_returns where sale_id = s.id;
  if s.total > 0 then f := least(v_ret / s.total, 1);
  else f := case when exists (select 1 from sale_items i where i.sale_id = s.id and i.qty > (select coalesce(sum(ri.qty), 0) from sale_return_items ri where ri.sale_item_id = i.id)) then 0 else 1 end; end if;
  v_want := floor(round(v_earn * (1 - f), 6)) - ceil(round(v_used * (1 - f), 6));
  if v_want <> v_have then
    update customers set points = greatest(0, points + (v_want - v_have)) where id = s.customer_id;
    insert into loyalty_moves (shop_id, customer_id, sale_id, points, note, member_id)
      values (s.shop_id, s.customer_id, s.id, v_want - v_have, 'إرجاع من فاتورة ' || s.invoice_no, new.member_id);
  end if;
  return new;
end $$;
revoke all on function public.return_loyalty() from public, anon, authenticated;
drop trigger if exists returns_loyalty on public.sale_returns;
create trigger returns_loyalty after update of total on public.sale_returns for each row execute function public.return_loyalty();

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
  if p_method = 'debt' and (p_customer is null or not public.has_perm(p_shop, 'debt')) then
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
      account_id, transfer_status, receipt_url, customer_id, cash_given, client_id, created_at, seller_id, gift)
    values (p_shop, v_no, v_member.id, 0, coalesce(p_discount, 0), 0, p_method,
      p_account, case when p_method = 'transfer' then p_transfer_status end, p_receipt_url,
      p_customer, p_cash_given, p_client_id, v_at, p_seller, coalesce(p_gift, false))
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
    offers = case when v_offer > 0 then v_off->'applied' end, total = v_total, credit_used = coalesce(v_credit, 0) where id = v_sale;
  if p_method = 'debt' and v_total - v_credit > 0 then
    insert into public.debt_moves (shop_id, customer_id, kind, amount, sale_id, created_at)
      values (p_shop, p_customer, 'take', v_total - v_credit, v_sale, v_at);
  end if;
  insert into public.shop_days (shop_id, day) values (p_shop, (v_at at time zone 'Asia/Gaza')::date) on conflict do nothing;
  return v_sale;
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
  if s.method = 'debt' and s.customer_id is not null and v_total > 0 then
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
  v_ret uuid; r_total numeric := 0; v_new uuid; used numeric := 0; left_amt numeric; v_cust uuid; v_new_total numeric := 0; v_no int;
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

  if s.method = 'debt' and s.customer_id is not null then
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
      perform set_config('daftari.xcredit', r_total::text, true);
      v_new := make_sale(s.shop_id, p_new, p_method, 0, p_account, p_transfer_status, null, v_cust, p_cash_given, null, null, p_seller, false, 0);
      perform set_config('daftari.xcredit', '', true);
      select credit_used, total into used, v_new_total from sales where id = v_new;
      update sales set exchange_return = v_ret where id = v_new;
    end if;
    left_amt := r_total - used;
    update sale_returns set to_exchange = used, to_credit = case when p_extra = 'credit' then left_amt else 0 end where id = v_ret;
    if p_extra = 'credit' and left_amt > 0 then
      insert into credit_moves (shop_id, customer_id, kind, amount, return_id, member_id, note)
        values (s.shop_id, v_cust, 'add', left_amt, v_ret, m.id, 'رصيد من تبديل فاتورة ' || s.invoice_no);
    end if;
  end if;
  if v_new is not null then select invoice_no, total into v_no, v_new_total from sales where id = v_new; end if;
  return jsonb_build_object('return_id', v_ret, 'returned', r_total, 'sale_id', v_new, 'invoice_no', v_no, 'new_total', v_new_total,
    'used', used, 'left', left_amt, 'to', case when left_amt > 0 then p_extra end,
    'pay', greatest(coalesce(v_new_total, 0) - used, 0));
end $function$;

-- 4) المورد رجّع حق البضاعة كاش: بيبين بالدرج
alter table public.stock_moves add column if not exists refund_method text;

CREATE OR REPLACE FUNCTION public.return_to_supplier(p_shop uuid, p_supplier uuid, p_items jsonb, p_reason text, p_refund text)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare it jsonb; p products; vr product_variants; m shop_members; q numeric; c numeric; tot numeric := 0; sname text;
begin
  if not public.has_perm(p_shop, 'stock') then raise exception 'ما عندك صلاحية البضاعة'; end if;
  select name into sname from suppliers where id = p_supplier and shop_id = p_shop;
  if not found then raise exception 'اختار المورد'; end if;
  select * into m from shop_members where shop_id = p_shop and user_id = auth.uid() and active;
  for it in select * from jsonb_array_elements(p_items) loop
    q := (it->>'qty')::numeric; c := coalesce((it->>'cost')::numeric, 0);
    select * into vr from product_variants where id = (it->>'product_id')::uuid and shop_id = p_shop for update;
    if found then select * into p from products where id = vr.product_id and shop_id = p_shop for update; p.name := p.name || ' - ' || vr.name; p.qty := vr.qty;
    else select * into p from products where id = (it->>'product_id')::uuid and shop_id = p_shop and not has_variants for update; end if;
    if p.id is null or q is null or q <= 0 then raise exception 'تأكد من الأصناف والكميات'; end if;
    if c <= 0 then c := p.buy_price; end if;
    if vr.id is not null then update product_variants set qty = qty - q where id = vr.id; else update products set qty = qty - q where id = p.id; end if;
    insert into stock_moves (shop_id, variant_id, product_id, name, kind, qty_change, unit_cost, value, reason, supplier_id, member_id, refund_method)
      values (p_shop, vr.id, p.id, p.name, 'supplier_return', -q, c, -round(q * c, 2), p_reason, p_supplier, m.id, case when p_refund in ('cash', 'transfer') then p_refund end);
    tot := tot + round(q * c, 2);
  end loop;
  if tot <= 0 then raise exception 'اختار شو بدك ترجّع'; end if;
  if p_refund = 'debt' then
    insert into supplier_moves (shop_id, supplier_id, kind, amount, member_id, note) values (p_shop, p_supplier, 'return', tot, m.id, coalesce('ترجيع: ' || p_reason, 'ترجيع بضاعة'));
  end if;
  perform public.log_activity(p_shop, 'supplier_return', 'رجّع بضاعة لـ ' || sname || case when p_refund = 'debt' then ' (من الدين)' when p_refund = 'transfer' then ' (رجّع المصاري تحويل)' else ' (رجّع المصاري كاش)' end, tot);
  return tot;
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
  -- بضاعة رجعت للمورد وأعطانا حقها كاش: دخلت على الدرج
  select coalesce(-sum(value),0) into sr from stock_moves where shop_id = p_shop and kind = 'supplier_return' and refund_method = 'cash' and created_at > v_since;
  return jsonb_build_object('since', v_since, 'closed_before', lc.id is not null, 'opening', v_open,
    'cash_sales', cs, 'transfer_sales', ts, 'debt_sales', ds, 'invoices', inv,
    'debt_cash', dc, 'expenses_cash', ex, 'supplier_cash', sp, 'returns_cash', rc,
    'deposits_cash', dep, 'credit_refunds_cash', crf, 'supplier_refund_cash', sr,
    'expected', round(v_open + cs + dc + dep + sr - ex - sp - rc - crf, 2));
end $function$;

-- 5) مصروف طالع من دفعة لمورد: لو تغيّر مبلغه أو طريقته، بيتغيّر بحساب المورد كمان، عشان الدرج والمورد يضلوا واحد
create or replace function public.sync_supplier_expense() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare mv supplier_moves; bal numeric;
begin
  if new.amount is not distinct from old.amount and new.method is not distinct from old.method then return new; end if;
  select * into mv from supplier_moves where expense_id = old.id and kind = 'pay';
  if not found then return new; end if;
  select balance into bal from supplier_balances where supplier_id = mv.supplier_id;
  if new.amount > coalesce(bal, 0) + mv.amount + 0.001 then raise exception 'المبلغ أكتر من اللي عليك للمورد'; end if;
  update supplier_moves set amount = new.amount, method = case when new.method = 'transfer' then 'transfer' else 'cash' end where id = mv.id;
  if mv.purchase_id is not null then update purchases set paid = new.amount where id = mv.purchase_id; end if;
  return new;
end $$;
revoke all on function public.sync_supplier_expense() from public, anon, authenticated;
drop trigger if exists expenses_supplier_sync on public.expenses;
create trigger expenses_supplier_sync before update of amount, method on public.expenses for each row execute function public.sync_supplier_expense();
