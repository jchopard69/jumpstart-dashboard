create function public.js_planning_space() returns bigint language sql stable security definer set search_path=''
as $$ select greatest(0,950000000-coalesce(sum((metadata->>'size')::bigint),0))::bigint from storage.objects $$;
revoke all on function public.js_planning_space() from public, anon, authenticated;
grant execute on function public.js_planning_space() to service_role;
