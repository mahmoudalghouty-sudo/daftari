-- دفتري: مين بيشوف شو

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

create or replace function public.is_member(p_shop uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.shop_members
    where shop_id = p_shop and user_id = auth.uid() and active);
$$;

create or replace function public.is_owner(p_shop uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.shop_members
    where shop_id = p_shop and user_id = auth.uid() and active and role = 'owner');
$$;

create or replace function public.has_perm(p_shop uuid, p_perm text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.shop_members m
    where m.shop_id = p_shop and m.user_id = auth.uid() and m.active
      and (m.role = 'owner'
        or (p_perm = 'discount' and m.can_discount)
        or (p_perm = 'debt' and m.can_debt)
        or (p_perm = 'stock' and m.can_stock)
        or (p_perm = 'reports' and m.can_reports)
        or (p_perm = 'expense' and m.can_expense)));
$$;

alter table public.admins enable row level security;
alter table public.shops enable row level security;
alter table public.shop_members enable row level security;
alter table public.activation_codes enable row level security;
alter table public.payment_accounts enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.customers enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.debt_moves enable row level security;
alter table public.expenses enable row level security;
alter table public.shop_days enable row level security;
alter table public.weekly_bills enable row level security;
alter table public.messages enable row level security;
alter table public.announcements enable row level security;

-- الإدارة
create policy admins_self on public.admins for select using (user_id = auth.uid());

-- المحلات: الأعضاء بيشوفوا محلهم، والإدارة بتشوف كل المحلات (معلومات المحل والاشتراك بس)
create policy shops_read on public.shops for select using (public.is_member(id) or public.is_admin());
create policy shops_owner_update on public.shops for update using (public.is_owner(id)) with check (public.is_owner(id));
create policy shops_admin_update on public.shops for update using (public.is_admin()) with check (public.is_admin());

-- منع التاجر من تغيير سعره أو حالته بنفسه
create or replace function public.guard_shop_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    new.daily_price := old.daily_price;
    new.status := old.status;
    new.trial_until := old.trial_until;
    new.next_invoice := old.next_invoice;
    new.phone := old.phone;
  end if;
  return new;
end $$;
create trigger shops_guard before update on public.shops for each row execute function public.guard_shop_update();

-- الأعضاء
create policy members_read on public.shop_members for select using (public.is_member(shop_id) or public.is_admin());
create policy members_owner_write on public.shop_members for all using (public.is_owner(shop_id)) with check (public.is_owner(shop_id));

-- الأكواد: الإدارة بس
create policy codes_admin on public.activation_codes for all using (public.is_admin()) with check (public.is_admin());

-- بيانات المحل: أعضاء المحل بس (الإدارة ما بتشوفها)
create policy accounts_read on public.payment_accounts for select using (public.is_member(shop_id));
create policy accounts_owner on public.payment_accounts for all using (public.is_owner(shop_id)) with check (public.is_owner(shop_id));

create policy categories_read on public.categories for select using (public.is_member(shop_id));
create policy categories_write on public.categories for all using (public.has_perm(shop_id,'stock')) with check (public.has_perm(shop_id,'stock'));

create policy products_read on public.products for select using (public.is_member(shop_id));
create policy products_write on public.products for all using (public.has_perm(shop_id,'stock')) with check (public.has_perm(shop_id,'stock'));

create policy customers_read on public.customers for select using (public.is_member(shop_id));
create policy customers_write on public.customers for insert with check (public.has_perm(shop_id,'debt'));
create policy customers_update on public.customers for update using (public.has_perm(shop_id,'debt')) with check (public.has_perm(shop_id,'debt'));

create policy sales_read on public.sales for select using (public.is_member(shop_id));
create policy sale_items_read on public.sale_items for select using (public.is_member(shop_id));
-- البيع نفسه بيصير من خلال make_sale بس

create policy debt_read on public.debt_moves for select using (public.is_member(shop_id));
create policy debt_write on public.debt_moves for insert with check (public.has_perm(shop_id,'debt'));

create policy expenses_read on public.expenses for select using (public.has_perm(shop_id,'expense') or public.has_perm(shop_id,'reports'));
create policy expenses_write on public.expenses for all using (public.has_perm(shop_id,'expense')) with check (public.has_perm(shop_id,'expense'));

create policy days_read on public.shop_days for select using (public.is_member(shop_id) or public.is_admin());

-- حساب دفتري الأسبوعي: صاحب المحل والإدارة
create policy bills_read on public.weekly_bills for select using (public.is_owner(shop_id) or public.is_admin());
create policy bills_owner_send on public.weekly_bills for update using (public.is_owner(shop_id)) with check (public.is_owner(shop_id));
create policy bills_admin on public.weekly_bills for all using (public.is_admin()) with check (public.is_admin());

create or replace function public.guard_bill_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    -- التاجر بيقدر يبعت الإشعار بس
    new.amount := old.amount; new.days := old.days; new.daily_price := old.daily_price;
    new.week_start := old.week_start; new.decided_at := old.decided_at;
    if new.status not in ('pending') or old.status = 'paid' then new.status := old.status; end if;
    new.sent_at := now();
  end if;
  return new;
end $$;
create trigger bills_guard before update on public.weekly_bills for each row execute function public.guard_bill_update();

-- الرسائل: التاجر بمحادثته، والإدارة بكل المحادثات
create policy messages_read on public.messages for select using (public.is_owner(shop_id) or public.is_admin());
create policy messages_owner_send on public.messages for insert with check (public.is_owner(shop_id) and not from_admin);
create policy messages_admin_send on public.messages for insert with check (public.is_admin() and from_admin);
create policy messages_admin_update on public.messages for update using (public.is_admin()) with check (public.is_admin());

create policy announcements_read on public.announcements for select using (auth.uid() is not null);
create policy announcements_admin on public.announcements for all using (public.is_admin()) with check (public.is_admin());
