-- ============================================================
-- 002 — Staff logins + company split (HOMICARE / CMP).
-- Paste into the Supabase SQL Editor and Run once. Safe to re-run.
-- ============================================================

-- 1) app_users — one row per person who can log in to the web app.
--    status: pending (signed up, waiting for the owner) | active | disabled
--    perms:  {"cash-in":"edit","leads":"view",...}  (missing tab = no access)
--    companies: which companies' records they may see, e.g. {homicare,cmp}
--    session_version: bumped on disable / password reset → kills old logins.
create table if not exists app_users (
  id                   bigint generated always as identity primary key,
  username             text        not null unique,          -- always lowercase
  display_name         text        not null,
  password_hash        text,                                  -- null = owner not set up yet
  status               text        not null default 'pending',
  is_owner             boolean     not null default false,
  must_change_password boolean     not null default false,
  perms                jsonb       not null default '{}'::jsonb,
  companies            text[]      not null default '{}',
  photo_path           text,
  session_version      int         not null default 1,
  failed_logins        int         not null default 0,
  locked_until         timestamptz,
  last_login_at        timestamptz,
  approved_at          timestamptz,
  created_at           timestamptz not null default now()
);
alter table app_users enable row level security;   -- only the server (service_role) can read it

-- The owner account. Password is chosen on first login (needs the old APP_PASSCODE once).
insert into app_users (username, display_name, status, is_owner, companies)
values ('howvin', 'Howvin', 'active', true, '{homicare,cmp}')
on conflict (username) do nothing;

-- 2) Every record belongs to a company: 'homicare' (spray granite) or 'cmp' (painting).
--    NULL = untagged (e.g. added by the Telegram bot) — only the owner sees those.
alter table records add column if not exists company text;
create index if not exists records_company_idx on records (company);

-- One-time: the records that exist today (the demo data) go to Homicare.
update records set company = 'homicare' where company is null and created_at < '2026-12-13';
