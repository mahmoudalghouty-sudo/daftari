-- دفتري: العمليات الأساسية

-- تسجيل محل جديد بكود التفعيل (بعد ما المستخدم يعمل حساب)
create or replace function public.register_shop(
  p_code text, p_phone text, p_shop_name text, p_owner_name text,
  p_shop_type text default 'other', p_currency text default 'ILS'
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_code public.activation_codes; v_shop uuid;
begin
  if auth.uid() is null then raise exception 'لازم تسجل دخول أول'; end if;
  if exists (select 1 from public.shop_members where user_id = auth.uid() and role = 'owner') then
    raise exception 'عندك محل مسجّل من قبل';
  end if;
  select * into v_code from public.activation_codes
    where upper(code) = upper(trim(p_code)) for update;
  if not found or v_code.cancelled then raise exception 'الكود مش صحيح'; end if;
  if v_code.used_at is not null then raise exception 'الكود انستخدم من قبل'; end if;
  if v_code.expires_at < now() then raise exception 'الكود انتهت مدته'; end if;
  if regexp_replace(v_code.phone, '\D', '', 'g') <> regexp_replace(p_phone, '\D', '', 'g') then
    raise exception 'الكود مش لهاد الرقم';
  end if;

  insert into public.shops (name, owner_name, phone, shop_type, currency)
    values (p_shop_name, p_owner_name, v_code.phone, p_shop_type, p_currency)
    returning id into v_shop;
  insert into public.shop_members (shop_id, user_id, role, name, phone)
    values (v_shop, auth.uid(), 'owner', p_owner_name, v_code.phone);
  update public.activation_codes set used_at = now(), used_by_shop = v_shop where id = v_code.id;
  return v_shop;
end $$;

-- كود جديد (للإدارة)
create or replace function public.new_activation_code(p_phone text, p_days integer default 2)
returns text language plpgsql security definer set search_path = public as $$
declare v_code text; chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; i int;
begin
  if not public.is_admin() then raise exception 'مش مسموح'; end if;
  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(chars, 1 + floor(random() * length(chars))::int, 1);
      if i = 3 then v_code := v_code || '-'; end if;
    end loop;
    exit when not exists (select 1 from public.activation_codes where code = v_code);
  end loop;
  insert into public.activation_codes (code, phone, expires_at)
    values (v_code, p_phone, now() + make_interval(days => greatest(p_days, 1)));
  return v_code;
end $$;

-- عملية بيع كاملة: بتسجل الفاتورة وبتنزّل البضاعة وبتسجل الدين لو في
-- p_items: [{"product_id": "...", "qty": 2}]
create or replace function public.make_sale(
  p_shop uuid, p_items jsonb, p_method text,
  p_discount numeric default 0, p_account uuid default null,
  p_transfer_status text default 'confirmed', p_receipt_url text default null,
  p_customer uuid default null, p_cash_given numeric default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_member public.shop_members; v_shop public.shops; v_sale uuid; v_no int;
  v_sub numeric := 0; v_total numeric; it jsonb; p public.products; q numeric;
begin
  select * into v_member from public.shop_members
    where shop_id = p_shop and user_id = auth.uid() and active;
  if not found then raise exception 'مش مسموح'; end if;
  select * into v_shop from public.shops where id = p_shop for update;
  if v_shop.status = 'off' then raise exception 'الحساب موقّف، تواصل مع إدارة دفتري'; end if;
  if p_discount > 0 and not public.has_perm(p_shop, 'discount') then raise exception 'ما عندك صلاحية الخصم'; end if;
  if p_method = 'debt' and (p_customer is null or not public.has_perm(p_shop, 'debt')) then
    raise exception 'ما عندك صلاحية الدين أو ما اخترت زبون';
  end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then raise exception 'الفاتورة فاضية'; end if;

  v_no := v_shop.next_invoice;
  update public.shops set next_invoice = next_invoice + 1 where id = p_shop;

  insert into public.sales (shop_id, invoice_no, member_id, subtotal, discount, total, method,
      account_id, transfer_status, receipt_url, customer_id, cash_given)
    values (p_shop, v_no, v_member.id, 0, coalesce(p_discount, 0), 0, p_method,
      p_account, case when p_method = 'transfer' then p_transfer_status end, p_receipt_url,
      p_customer, p_cash_given)
    returning id into v_sale;

  for it in select * from jsonb_array_elements(p_items) loop
    q := (it->>'qty')::numeric;
    select * into p from public.products where id = (it->>'product_id')::uuid and shop_id = p_shop for update;
    if not found or q <= 0 then raise exception 'صنف مش موجود'; end if;
    insert into public.sale_items (sale_id, shop_id, product_id, name, qty, price, cost)
      values (v_sale, p_shop, p.id, p.name, q, p.sell_price, p.buy_price);
    update public.products set qty = qty - q where id = p.id;
    v_sub := v_sub + q * p.sell_price;
  end loop;

  v_total := greatest(v_sub - coalesce(p_discount, 0), 0);
  update public.sales set subtotal = v_sub, total = v_total where id = v_sale;

  if p_method = 'debt' then
    insert into public.debt_moves (shop_id, customer_id, kind, amount, sale_id)
      values (p_shop, p_customer, 'take', v_total, v_sale);
  end if;

  insert into public.shop_days (shop_id, day) values (p_shop, (now() at time zone 'Asia/Hebron')::date)
    on conflict do nothing;
  return v_sale;
end $$;

-- ملخص اليوم للصفحة الرئيسية
create or replace function public.today_summary(p_shop uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_day date := (now() at time zone 'Asia/Hebron')::date; r jsonb;
begin
  if not public.is_member(p_shop) then raise exception 'مش مسموح'; end if;
  select jsonb_build_object(
    'sales', coalesce(sum(s.total), 0),
    'transfer', coalesce(sum(s.total) filter (where s.method = 'transfer'), 0),
    'cash', coalesce(sum(s.total) filter (where s.method = 'cash'), 0),
    'debt', coalesce(sum(s.total) filter (where s.method = 'debt'), 0),
    'invoices', count(*),
    'profit', case when public.has_perm(p_shop, 'reports') then coalesce((
        select sum(i.qty * (i.price - i.cost)) from public.sale_items i join public.sales s2 on s2.id = i.sale_id
        where s2.shop_id = p_shop and (s2.created_at at time zone 'Asia/Hebron')::date = v_day), 0)
        - coalesce(sum(s.discount), 0) end,
    'expenses', case when public.has_perm(p_shop, 'reports') then coalesce((
        select sum(amount) from public.expenses where shop_id = p_shop and spent_on = v_day), 0) end
  ) into r
  from public.sales s where s.shop_id = p_shop and (s.created_at at time zone 'Asia/Hebron')::date = v_day;
  return r;
end $$;

-- رصيد ديون الزباين
create or replace view public.customer_balances with (security_invoker = true) as
  select c.id as customer_id, c.shop_id, c.name, c.phone,
    coalesce(sum(case when d.kind = 'take' then d.amount else -d.amount end), 0) as balance,
    max(d.created_at) filter (where d.kind = 'pay') as last_pay
  from public.customers c left join public.debt_moves d on d.customer_id = c.id
  group by c.id;

-- حساب الأسبوع لكل محل (الإدارة بتشغله، أو بيشتغل لحاله كل سبت)
create or replace function public.build_weekly_bills(p_week_start date)
returns integer language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is not null and not public.is_admin() then raise exception 'مش مسموح'; end if;
  insert into public.weekly_bills (shop_id, week_start, days, daily_price, amount)
    select s.id, p_week_start, count(d.day), s.daily_price, count(d.day) * s.daily_price
    from public.shops s
    left join public.shop_days d on d.shop_id = s.id and d.day >= p_week_start and d.day < p_week_start + 7
    where s.status <> 'off' and s.trial_until < p_week_start + 7
    group by s.id
  on conflict (shop_id, week_start) do update set days = excluded.days, amount = excluded.amount
    where public.weekly_bills.status = 'unpaid';
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function public.build_weekly_bills(date) from anon;
revoke execute on function public.new_activation_code(text, integer) from anon;
revoke execute on function public.register_shop(text, text, text, text, text, text) from anon;
revoke execute on function public.make_sale(uuid, jsonb, text, numeric, uuid, text, text, uuid, numeric) from anon;
revoke execute on function public.today_summary(uuid) from anon;
