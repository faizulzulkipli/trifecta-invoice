-- =====================================================================
-- Trifecta Academy Invoice System  -  Supabase (PostgreSQL) schema
-- Run this whole file once in: Supabase Dashboard > SQL Editor > New query
-- Safe to re-run: uses IF NOT EXISTS / ON CONFLICT where possible.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. Company settings (single row)
-- ---------------------------------------------------------------------
create table if not exists settings (
  id                int primary key default 1 check (id = 1),
  company_name      text not null default 'Trifecta Academy',
  reg_no            text default '',
  address           text default '',
  phone             text default '',
  email             text default '',
  website           text default '',
  bank_name         text default '',
  bank_account_no   text default '',
  bank_account_name text default '',
  invoice_prefix    text not null default 'INV',
  receipt_prefix    text not null default 'RCP',
  next_invoice_no   int  not null default 1,
  next_receipt_no   int  not null default 1,
  payment_terms_days int not null default 7,
  default_due_day   int  not null default 7,      -- due on the Nth day of the billing month
  currency          text not null default 'RM',
  invoice_footer    text default 'Thank you. Fees are payable on or before the due date. This is a computer generated document.',
  print_size        text not null default 'A5' check (print_size in ('A4','A5')),
  payment_qr        text default '',   -- DuitNow / bank QR image (data URL)
  updated_at        timestamptz not null default now()
);

insert into settings (id) values (1) on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 2. Users (staff logins)
-- ---------------------------------------------------------------------
create table if not exists users (
  id            bigint generated always as identity primary key,
  email         text not null unique,
  name          text not null,
  password_hash text not null,
  role          text not null default 'staff' check (role in ('admin','staff')),
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 3. Parents (the billing contact / customer)
-- ---------------------------------------------------------------------
create table if not exists parents (
  id         bigint generated always as identity primary key,
  code       text unique,
  name       text not null,
  phone      text default '',
  email      text default '',
  address    text default '',
  ic_no      text default '',
  notes      text default '',
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists parents_name_idx on parents (lower(name));

-- ---------------------------------------------------------------------
-- 4. Students
-- ---------------------------------------------------------------------
create table if not exists students (
  id         bigint generated always as identity primary key,
  parent_id  bigint not null references parents(id) on delete restrict,
  name       text not null,
  school     text default '',
  level      text default '',            -- e.g. Standard 5, Form 4
  ic_no      text default '',
  join_date  date default current_date,
  status     text not null default 'active' check (status in ('active','inactive','graduated')),
  notes      text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists students_parent_idx on students (parent_id);

-- ---------------------------------------------------------------------
-- 5. Products (subjects / fee items)
-- ---------------------------------------------------------------------
create table if not exists products (
  id          bigint generated always as identity primary key,
  code        text unique,
  name        text not null,
  category    text not null default 'subject' check (category in ('subject','registration','material','exam','other')),
  recurring   boolean not null default true,      -- true = billed monthly via enrolment
  billing_type text not null default 'monthly' check (billing_type in ('monthly','hourly')),  -- hourly: price is per hour
  price       numeric(12,2) not null default 0,
  description text default '',
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 6. Enrolments (which student takes which subject, at what monthly fee)
-- ---------------------------------------------------------------------
create table if not exists enrolments (
  id          bigint generated always as identity primary key,
  student_id  bigint not null references students(id) on delete cascade,
  product_id  bigint not null references products(id) on delete restrict,
  monthly_fee numeric(12,2) not null default 0,
  hours_per_month numeric(6,2),            -- usual hours (hourly subjects only)
  class_day   text default '',            -- e.g. Sat 10:00-12:00
  start_date  date not null default current_date,
  end_date    date,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
-- for databases created before hourly billing existed (safe to re-run)
alter table products  add column if not exists billing_type text not null default 'monthly' check (billing_type in ('monthly','hourly'));
alter table enrolments add column if not exists hours_per_month numeric(6,2);
alter table settings add column if not exists payment_qr text default '';
create index if not exists enrolments_student_idx on enrolments (student_id);
create unique index if not exists enrolments_unique_active on enrolments (student_id, product_id) where active;

-- ---------------------------------------------------------------------
-- 7. Invoices
-- ---------------------------------------------------------------------
create table if not exists invoices (
  id           bigint generated always as identity primary key,
  number       text not null unique,
  parent_id    bigint not null references parents(id) on delete restrict,
  issue_date   date not null default current_date,
  due_date     date not null default current_date,
  period_month date,                          -- first day of billed month (monthly tuition)
  source       text not null default 'manual' check (source in ('manual','auto')),
  status       text not null default 'unpaid' check (status in ('unpaid','partial','paid','void')),
  subtotal     numeric(12,2) not null default 0,
  discount     numeric(12,2) not null default 0,
  ref_commission numeric(12,2) not null default 0,
  total        numeric(12,2) not null default 0,
  amount_paid  numeric(12,2) not null default 0,
  balance      numeric(12,2) not null default 0,
  notes        text default '',
  created_by   bigint references users(id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
alter table invoices add column if not exists ref_commission numeric(12,2) not null default 0;
create index if not exists invoices_parent_idx on invoices (parent_id);
create index if not exists invoices_issue_idx  on invoices (issue_date);
create index if not exists invoices_period_idx on invoices (period_month);
create index if not exists invoices_open_idx on invoices (due_date) where status in ('unpaid','partial');
-- Only one non-void auto-generated invoice per parent per month
create unique index if not exists invoices_auto_unique
  on invoices (parent_id, period_month)
  where source = 'auto' and status <> 'void';

create table if not exists invoice_items (
  id          bigint generated always as identity primary key,
  invoice_id  bigint not null references invoices(id) on delete cascade,
  product_id  bigint references products(id) on delete set null,
  student_id  bigint references students(id) on delete set null,
  description text not null,
  qty         numeric(10,2) not null default 1,
  unit_price  numeric(12,2) not null default 0,
  amount      numeric(12,2) not null default 0
);
create index if not exists invoice_items_invoice_idx on invoice_items (invoice_id);
create index if not exists invoice_items_product_idx on invoice_items (product_id);

-- ---------------------------------------------------------------------
-- 8. Payments (receipts) and their allocation to invoices
-- ---------------------------------------------------------------------
create table if not exists payments (
  id           bigint generated always as identity primary key,
  receipt_no   text not null unique,
  parent_id    bigint not null references parents(id) on delete restrict,
  payment_date date not null default current_date,
  method       text not null default 'cash'
                 check (method in ('cash','bank_transfer','duitnow','online_banking','cheque','card','ewallet','other')),
  reference    text default '',
  amount       numeric(12,2) not null check (amount > 0),
  notes        text default '',
  status       text not null default 'valid' check (status in ('valid','void')),
  created_by   bigint references users(id),
  created_at   timestamptz not null default now()
);
create index if not exists payments_parent_idx on payments (parent_id);
create index if not exists payments_date_idx   on payments (payment_date);
create index if not exists payments_status_date_idx on payments (status, payment_date);

create table if not exists payment_allocations (
  id         bigint generated always as identity primary key,
  payment_id bigint not null references payments(id) on delete cascade,
  invoice_id bigint not null references invoices(id) on delete restrict,
  amount     numeric(12,2) not null check (amount > 0)
);
create index if not exists alloc_payment_idx on payment_allocations (payment_id);
create index if not exists alloc_invoice_idx on payment_allocations (invoice_id);

-- ---------------------------------------------------------------------
-- 8b. Activity log (who did what) - written by the app, shown in Activity Log (admin)
-- ---------------------------------------------------------------------
create table if not exists audit_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  user_id    bigint,
  user_email text,
  action     text not null,
  path       text,
  status     int,
  ip         text,
  detail     text
);
create index if not exists audit_log_at_idx on audit_log (at desc);

-- ---------------------------------------------------------------------
-- 9. Functions
-- ---------------------------------------------------------------------

-- Next document number, e.g. INV-2026-00001 / RCP-2026-00001 (atomic)
create or replace function next_doc_no(kind text, p_date date default current_date) returns text
language plpgsql as $$
declare
  v_prefix text;
  v_n int;
begin
  if kind = 'invoice' then
    update settings set next_invoice_no = next_invoice_no + 1 where id = 1
      returning invoice_prefix, next_invoice_no - 1 into v_prefix, v_n;
  elsif kind = 'receipt' then
    update settings set next_receipt_no = next_receipt_no + 1 where id = 1
      returning receipt_prefix, next_receipt_no - 1 into v_prefix, v_n;
  else
    raise exception 'unknown document kind %', kind;
  end if;
  return v_prefix || '-' || to_char(p_date, 'YYYY') || '-' || lpad(v_n::text, 5, '0');
end $$;

-- Recalculate an invoice's totals, paid amount, balance and status
create or replace function recalc_invoice(p_id bigint) returns void
language plpgsql as $$
declare
  v_status text;
  v_sub numeric(12,2);
  v_disc numeric(12,2);
  v_ref numeric(12,2);
  v_total numeric(12,2);
  v_paid numeric(12,2);
begin
  select status, discount, coalesce(ref_commission, 0) into v_status, v_disc, v_ref from invoices where id = p_id;
  if v_status is null or v_status = 'void' then return; end if;

  select coalesce(sum(amount), 0) into v_sub from invoice_items where invoice_id = p_id;
  select coalesce(sum(a.amount), 0) into v_paid
    from payment_allocations a
    join payments p on p.id = a.payment_id
   where a.invoice_id = p_id and p.status = 'valid';

  v_total := greatest(v_sub - v_disc - v_ref, 0);

  update invoices set
    subtotal    = v_sub,
    total       = v_total,
    amount_paid = v_paid,
    balance     = v_total - v_paid,
    status      = case when v_paid >= v_total then 'paid'
                       when v_paid > 0 then 'partial'
                       else 'unpaid' end,
    updated_at  = now()
  where id = p_id;
end $$;

-- ---------------------------------------------------------------------
-- 10. Row Level Security
-- The app server connects with the database owner role (bypasses RLS).
-- Enabling RLS with NO policies blocks anyone using the public anon key.
-- ---------------------------------------------------------------------
alter table settings            enable row level security;
alter table users               enable row level security;
alter table parents             enable row level security;
alter table students            enable row level security;
alter table products            enable row level security;
alter table enrolments          enable row level security;
alter table invoices            enable row level security;
alter table invoice_items       enable row level security;
alter table payments            enable row level security;
alter table payment_allocations enable row level security;
alter table audit_log           enable row level security;

-- Belt and braces: Supabase's public "anon" and "authenticated" keys must never touch these tables or
-- functions (this app does not use them). Skipped automatically on a plain PostgreSQL without those roles.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on all tables    in schema public from anon, authenticated;
    revoke all on all sequences in schema public from anon, authenticated;
    revoke all on all functions in schema public from anon, authenticated;
    alter default privileges in schema public revoke all on tables    from anon, authenticated;
    alter default privileges in schema public revoke all on functions from anon, authenticated;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 11. Default data (edit or delete freely after first login)
-- ---------------------------------------------------------------------
update settings set
  company_name = 'Trifecta Academy',
  address      = 'Your centre address here',
  phone        = '',
  email        = '',
  bank_name    = 'Maybank',
  bank_account_no   = '0000 0000 0000',
  bank_account_name = 'Trifecta Academy'
where id = 1 and address = '';

insert into products (code, name, category, recurring, price, description) values
  ('REG',     'Registration Fee',                 'registration', false,  50.00, 'One-time registration fee'),
  ('MOD',     'Module / Workbook Fee',            'material',     false,  40.00, 'Learning materials'),
  ('EXM',     'Mock Exam Fee',                    'exam',         false,  30.00, 'Mock exam papers and marking'),
  ('MTH-P',   'Mathematics (Primary)',            'subject',      true,   80.00, 'Monthly tuition - 4 lessons'),
  ('ENG-P',   'English (Primary)',                'subject',      true,   80.00, 'Monthly tuition - 4 lessons'),
  ('BM-P',    'Bahasa Melayu (Primary)',          'subject',      true,   80.00, 'Monthly tuition - 4 lessons'),
  ('SCI-P',   'Science (Primary)',                'subject',      true,   80.00, 'Monthly tuition - 4 lessons'),
  ('MTH-S',   'Mathematics (Secondary)',          'subject',      true,  120.00, 'Monthly tuition - 4 lessons'),
  ('ADM-S',   'Additional Mathematics (SPM)',     'subject',      true,  140.00, 'Monthly tuition - 4 lessons'),
  ('ENG-S',   'English (Secondary)',              'subject',      true,  120.00, 'Monthly tuition - 4 lessons'),
  ('BM-S',    'Bahasa Melayu (Secondary)',        'subject',      true,  120.00, 'Monthly tuition - 4 lessons'),
  ('SCI-S',   'Science (Secondary)',              'subject',      true,  120.00, 'Monthly tuition - 4 lessons'),
  ('PHY',     'Physics (SPM)',                    'subject',      true,  130.00, 'Monthly tuition - 4 lessons'),
  ('CHM',     'Chemistry (SPM)',                  'subject',      true,  130.00, 'Monthly tuition - 4 lessons'),
  ('BIO',     'Biology (SPM)',                    'subject',      true,  130.00, 'Monthly tuition - 4 lessons')
on conflict (code) do nothing;
