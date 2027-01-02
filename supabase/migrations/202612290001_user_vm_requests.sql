create table if not exists public.vm_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','provisioning','ready','failed','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists vm_requests_one_pending_per_user
  on public.vm_requests(user_id) where status in ('pending','provisioning');
alter table public.vm_requests enable row level security;
revoke all on public.vm_requests from anon, authenticated;
grant select on public.vm_requests to authenticated;
grant insert (user_id, status) on public.vm_requests to authenticated;
drop policy if exists "users read their own VM requests" on public.vm_requests;
create policy "users read their own VM requests" on public.vm_requests
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists "users create their own pending VM request" on public.vm_requests;
create policy "users create their own pending VM request" on public.vm_requests
  for insert to authenticated with check (auth.uid() = user_id and status = 'pending');
