alter table public.vm_requests
  add column if not exists attempt_count integer not null default 0,
  add column if not exists lease_until timestamptz,
  add column if not exists sandbox_name text,
  add column if not exists last_error text;
alter table public.vm_requests drop constraint if exists vm_requests_status_check;
alter table public.vm_requests add constraint vm_requests_status_check
  check (status in ('pending','provisioning','ready','failed','cancelled'));
create table if not exists public.user_vms (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null unique references auth.users(id) on delete cascade,
 request_id uuid not null unique references public.vm_requests(id) on delete cascade,
 sandbox_name text not null unique,
 region text not null default 'bom1',
 status text not null default 'provisioning' check(status in ('provisioning','ready','stopped','failed','suspended')),
 desktop_port integer not null default 8081,
 terminal_port integer not null default 8080,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 last_heartbeat timestamptz
);
alter table public.user_vms enable row level security;
revoke all on public.user_vms from anon,authenticated;
grant select on public.user_vms to authenticated;
grant all on public.user_vms to service_role;
grant all on public.vm_requests to service_role;
drop policy if exists "users read their own VM" on public.user_vms;
create policy "users read their own VM" on public.user_vms for select to authenticated using(auth.uid()=user_id);
create table if not exists public.mcp_connections (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 name text not null check(char_length(name) between 2 and 80),
 endpoint_url text not null,
 transport text not null default 'streamable-http' check(transport='streamable-http'),
 auth_mode text not null default 'public' check(auth_mode='public'),
 credential_ref text,
 status text not null default 'pending' check(status in ('pending','connected','disabled','error')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(user_id,endpoint_url)
);
alter table public.mcp_connections enable row level security;
revoke all on public.mcp_connections from anon,authenticated;
grant select,delete on public.mcp_connections to authenticated;
grant insert (user_id,name,endpoint_url,transport,auth_mode,credential_ref) on public.mcp_connections to authenticated;
grant all on public.mcp_connections to service_role;
drop policy if exists "users manage their own MCP connections" on public.mcp_connections;
create policy "users manage their own MCP connections" on public.mcp_connections for all to authenticated using(auth.uid()=user_id) with check(auth.uid()=user_id);
create table if not exists public.plugin_catalog (
 slug text primary key,
 name text not null,
 description text not null default '',
 manifest_url text,
 publisher text not null default 'Super IT World',
 approved boolean not null default false,
 created_at timestamptz not null default now()
);
alter table public.plugin_catalog enable row level security;
revoke all on public.plugin_catalog from anon,authenticated;
grant select on public.plugin_catalog to authenticated;
grant all on public.plugin_catalog to service_role;
drop policy if exists "authenticated users read approved plugins" on public.plugin_catalog;
create policy "authenticated users read approved plugins" on public.plugin_catalog for select to authenticated using(approved=true);
create table if not exists public.user_plugin_installs (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 plugin_slug text not null references public.plugin_catalog(slug) on delete cascade,
 enabled boolean not null default true,
 settings jsonb not null default '{}'::jsonb,
 installed_at timestamptz not null default now(),
 unique(user_id,plugin_slug)
);
alter table public.user_plugin_installs enable row level security;
revoke all on public.user_plugin_installs from anon,authenticated;
grant select,delete on public.user_plugin_installs to authenticated;
grant insert (user_id,plugin_slug,enabled,settings) on public.user_plugin_installs to authenticated;
grant update (user_id,plugin_slug,enabled,settings) on public.user_plugin_installs to authenticated;
grant all on public.user_plugin_installs to service_role;
drop policy if exists "users manage their own plugin installs" on public.user_plugin_installs;
create policy "users manage their own approved plugin installs" on public.user_plugin_installs for all to authenticated using(auth.uid()=user_id) with check(auth.uid()=user_id and exists(select 1 from public.plugin_catalog p where p.slug=plugin_slug and p.approved=true));
create or replace function public.claim_next_vm_request()
returns setof public.vm_requests language plpgsql security definer set search_path=pg_catalog,public,pg_temp
as $$
declare v_request public.vm_requests;
begin
 select * into v_request from public.vm_requests
 where (status='pending' or status='provisioning') and (lease_until is null or lease_until<now())
 order by created_at limit 1 for update skip locked;
 if not found then return; end if;
 update public.vm_requests set status='provisioning',attempt_count=attempt_count+1,lease_until=now()+interval '4 minutes',updated_at=now()
 where id=v_request.id returning * into v_request;
 return next v_request;
end;
$$;
revoke all on function public.claim_next_vm_request() from public,anon,authenticated;
grant execute on function public.claim_next_vm_request() to service_role;
