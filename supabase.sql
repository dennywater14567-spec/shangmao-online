create table if not exists public.shangmao_store (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.shangmao_store enable row level security;
grant select, insert, update, delete on public.shangmao_store to service_role;
