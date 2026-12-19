-- دفتري: الجداول الأساسية

create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.shops (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_name text not null,
  phone text not null,
  shop_type text not null default 'other' check (shop_type in ('market','clothes','home','pharma','tech','other')),
  currency text not null default 'ILS' check (currency in ('ILS','USD','JOD')),
  daily_price numeric(10,2) not null default 0,
  status text not null default 'trial' check (status in ('trial','active','late','off')),
  trial_until date not null default (current_date + 30),
  next_invoice integer not null default 1,
  created_at timestamptz not null default now()
);

create table public.shop_members (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'cashier' check (role in ('owner','cashier')),
  name text not null,
  phone text,
  active boolean not null default true,
  can_discount boolean not null default false,
  can_debt boolean not null default false,
  can_stock boolean not null default false,
  can_reports boolean not null default false,
  can_expense boolean not null default false,
  created_at timestamptz not null default now(),
  unique (shop_id, user_id)
);

create table public.activation_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  phone text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by_shop uuid references public.shops(id) on delete set null,
  cancelled boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.payment_accounts (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  kind text not null check (kind in ('bank','wallet')),
  label text not null,
  number text,
  created_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null,
  unique (shop_id, name)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  name text not null,
  barcode text,
  buy_price numeric(12,2) not null default 0,
  sell_price numeric(12,2) not null default 0,
  qty numeric(12,2) not null default 0,
  alert_qty numeric(12,2) not null default 5,
  expiry_date date,
  image_url text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index products_shop_idx on public.products(shop_id);
create index products_barcode_idx on public.products(shop_id, barcode);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null,
  phone text,
  created_at timestamptz not null default now()
);
create index customers_shop_idx on public.customers(shop_id);

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  invoice_no integer not null,
  member_id uuid references public.shop_members(id) on delete set null,
  subtotal numeric(12,2) not null,
  discount numeric(12,2) not null default 0,
  total numeric(12,2) not null,
  method text not null check (method in ('transfer','cash','debt')),
  account_id uuid references public.payment_accounts(id) on delete set null,
  transfer_status text check (transfer_status in ('confirmed','pending')),
  receipt_url text,
  customer_id uuid references public.customers(id) on delete set null,
  cash_given numeric(12,2),
  created_at timestamptz not null default now(),
  unique (shop_id, invoice_no)
);
create index sales_shop_time_idx on public.sales(shop_id, created_at desc);

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  name text not null,
  qty numeric(12,2) not null,
  price numeric(12,2) not null,
  cost numeric(12,2) not null default 0
);
create index sale_items_sale_idx on public.sale_items(sale_id);

create table public.debt_moves (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  kind text not null check (kind in ('take','pay')),
  amount numeric(12,2) not null check (amount > 0),
  sale_id uuid references public.sales(id) on delete set null,
  method text check (method in ('transfer','cash')),
  note text,
  created_at timestamptz not null default now()
);
create index debt_moves_customer_idx on public.debt_moves(customer_id);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  kind text not null check (kind in ('goods','rent','power','water','pay','truck','fix','other')),
  amount numeric(12,2) not null check (amount > 0),
  method text not null default 'cash' check (method in ('transfer','cash')),
  note text,
  receipt_url text,
  recurring boolean not null default false,
  spent_on date not null default current_date,
  created_at timestamptz not null default now()
);
create index expenses_shop_idx on public.expenses(shop_id, spent_on desc);

-- الأيام اللي اشتغل فيها المحل (عشان المبلغ اليومي)
create table public.shop_days (
  shop_id uuid not null references public.shops(id) on delete cascade,
  day date not null,
  primary key (shop_id, day)
);

-- حساب التاجر الأسبوعي مع دفتري
create table public.weekly_bills (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  week_start date not null,
  days integer not null default 0,
  daily_price numeric(10,2) not null,
  amount numeric(12,2) not null,
  status text not null default 'unpaid' check (status in ('unpaid','pending','paid','rejected')),
  receipt_url text,
  sent_at timestamptz,
  decided_at timestamptz,
  unique (shop_id, week_start)
);

-- رسائل الدعم بين التاجر والإدارة
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  from_admin boolean not null default false,
  body text,
  image_url text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index messages_shop_idx on public.messages(shop_id, created_at);

-- إعلانات لكل التجار
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  body text not null,
  created_at timestamptz not null default now()
);
