-- Avoid re-entering profiles_select_self when checking the current session.
create or replace function public.is_agency_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'agency_admin');
$$;
-- Keep profile edits, reserve role and workspace assignments for administrators.
create or replace function public.js_guard_profile_assignment()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if current_user in ('authenticated','anon') and not public.is_agency_admin() and
     (new.id,new.role,new.tenant_id) is distinct from (old.id,old.role,old.tenant_id) then
    raise exception 'Administrator required' using errcode='42501';
  end if;
  return new;
end;
$$;
create trigger js_guard_profile_assignment before update of id,role,tenant_id on public.profiles
for each row execute function public.js_guard_profile_assignment();

