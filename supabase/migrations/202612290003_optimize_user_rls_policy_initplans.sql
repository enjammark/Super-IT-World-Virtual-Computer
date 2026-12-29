drop policy if exists "users manage their own MCP connections" on public.mcp_connections;
create policy "users manage their own MCP connections" on public.mcp_connections
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "users manage their own approved plugin installs" on public.user_plugin_installs;
create policy "users manage their own approved plugin installs" on public.user_plugin_installs
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.plugin_catalog p
      where p.slug = plugin_slug and p.approved = true
    )
  );

drop policy if exists "users read their own VM" on public.user_vms;
create policy "users read their own VM" on public.user_vms
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "users create their own pending VM request" on public.vm_requests;
create policy "users create their own pending VM request" on public.vm_requests
  for insert to authenticated
  with check ((select auth.uid()) = user_id and status = 'pending');

drop policy if exists "users read their own VM requests" on public.vm_requests;
create policy "users read their own VM requests" on public.vm_requests
  for select to authenticated
  using ((select auth.uid()) = user_id);
