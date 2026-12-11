-- Execute este arquivo no SQL Editor do seu projeto Supabase.
create extension if not exists pgcrypto;

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.support_requests (
  id uuid primary key default gen_random_uuid(),
  ticket_code text not null unique default upper(substr(encode(gen_random_bytes(6),'hex'),1,8)),
  phone text not null check (char_length(phone) between 10 and 20),
  reason text not null check (char_length(reason) between 5 and 1000),
  status text not null default 'waiting' check (status in ('waiting','active','done','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.admins enable row level security;
alter table public.support_requests enable row level security;

-- Público pode APENAS enviar solicitação; não pode consultar a fila nem números de terceiros.
drop policy if exists "public can create requests" on public.support_requests;
create policy "public can create requests"
on public.support_requests for insert to anon, authenticated
with check (status = 'waiting');

-- Somente usuários adicionados à tabela admins podem consultar e administrar solicitações.
drop policy if exists "admins can read requests" on public.support_requests;
create policy "admins can read requests"
on public.support_requests for select to authenticated
using (exists (select 1 from public.admins a where a.user_id = auth.uid()));

drop policy if exists "admins can update requests" on public.support_requests;
create policy "admins can update requests"
on public.support_requests for update to authenticated
using (exists (select 1 from public.admins a where a.user_id = auth.uid()))
with check (exists (select 1 from public.admins a where a.user_id = auth.uid()));

drop policy if exists "admins can delete requests" on public.support_requests;
create policy "admins can delete requests"
on public.support_requests for delete to authenticated
using (exists (select 1 from public.admins a where a.user_id = auth.uid()));

drop policy if exists "admins can read own admin row" on public.admins;
create policy "admins can read own admin row"
on public.admins for select to authenticated
using (user_id = auth.uid());

-- IMPORTANTE: depois de criar o usuário proprietário em Authentication > Users,
-- copie o UUID dele e execute:
-- insert into public.admins (user_id) values ('COLE-O-UUID-DO-PROPRIETARIO');
--
-- Não crie políticas públicas de SELECT para support_requests.
-- Nunca coloque a service_role key no app.js.
