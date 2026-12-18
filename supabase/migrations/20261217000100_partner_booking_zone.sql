create function public.get_partner_booking_setup_v2(p_country_code text, p_slug text)
returns table (duration_minutes integer, minimum_notice_hours integer, booking_horizon_days integer, services jsonb, timezone text)
language sql stable security definer set search_path = ''
as $$
  select setup.*, w.timezone
  from public.get_partner_booking_setup(p_country_code, p_slug) setup
  join public.partner_pages p on p.country_code = upper(btrim(p_country_code))
    and p.slug = lower(btrim(p_slug)) and p.status = 'published' and p.scheduling_enabled
  join public.workspaces w on w.id = p.workspace_id;
$$;
revoke all on function public.get_partner_booking_setup_v2(text,text) from public;
grant execute on function public.get_partner_booking_setup_v2(text,text) to anon, authenticated;
