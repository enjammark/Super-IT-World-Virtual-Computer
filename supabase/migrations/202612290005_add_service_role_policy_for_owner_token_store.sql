drop policy if exists "service role manages SIW service tokens" on public.siw_service_tokens;
create policy "service role manages SIW service tokens" on public.siw_service_tokens
  for all to service_role using (true) with check (true);
