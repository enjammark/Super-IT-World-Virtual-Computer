create table if not exists public.siw_service_tokens (
  name text primary key,
  token_hash text not null,
  created_at timestamptz not null default now()
);
alter table public.siw_service_tokens enable row level security;
revoke all on public.siw_service_tokens from public, anon, authenticated;
grant all on public.siw_service_tokens to service_role;

insert into public.siw_service_tokens(name, token_hash)
values ('owner-fleet', 'aa6f86801736330393b82be3d19a02abce7ae9c70f5a4d85f5658c9ceb17a2f6')
on conflict (name) do update set token_hash = excluded.token_hash;

create or replace function public.verify_siw_service_token(p_name text, p_token text)
returns boolean
language sql
security definer
set search_path = pg_catalog, public, extensions
as $$
  select exists (
    select 1 from public.siw_service_tokens
    where name = p_name
      and token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  );
$$;
revoke all on function public.verify_siw_service_token(text, text) from public, anon, authenticated;
grant execute on function public.verify_siw_service_token(text, text) to service_role;

drop policy if exists "service role manages SIW service tokens" on public.siw_service_tokens;
create policy "service role manages SIW service tokens" on public.siw_service_tokens
  for all to service_role using (true) with check (true);
