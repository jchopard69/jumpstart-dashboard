alter type public.sync_status add value if not exists 'partial';

create table public.sync_jobs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  social_account_id uuid not null references public.social_accounts(id) on delete cascade,
  status text not null check (status in ('queued','running','success','partial','failed')),
  trigger_source text not null default 'cron',
  attempts int not null default 0,
  max_attempts int not null default 3,
  lease_until timestamptz,
  next_attempt_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  rows_upserted int not null default 0,
  posts_upserted int not null default 0,
  posts_failed int not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index sync_jobs_active on public.sync_jobs(social_account_id)
  where status in ('queued','running');
create index sync_jobs_due on public.sync_jobs(status,next_attempt_at);
create index sync_jobs_history on public.sync_jobs(tenant_id,created_at desc);
create index sync_logs_account_latest on public.sync_logs(social_account_id,started_at desc);
create index sync_jobs_leases on public.sync_jobs(lease_until) where status='running';

alter table public.sync_jobs enable row level security;
revoke all on public.sync_jobs from public, anon, authenticated;
grant select on public.sync_jobs to authenticated;
grant all on public.sync_jobs to service_role;
create policy sync_jobs_admin_read on public.sync_jobs for select to authenticated
  using (public.is_agency_admin());

create function public.enqueue_sync_jobs(p_tenant uuid, p_platform text, p_source text)
returns int language sql set search_path = '' as $$
  with inserted as (
    insert into public.sync_jobs(tenant_id,social_account_id,status,trigger_source)
    select a.tenant_id,a.id,'queued',p_source
    from public.social_accounts a join public.tenants t on t.id=a.tenant_id
    where t.is_active and not t.is_demo and a.auth_status='active'
      and (p_tenant is null or a.tenant_id=p_tenant)
      and (p_platform is null or a.platform::text=p_platform)
    order by a.id
    on conflict (social_account_id) where status in ('queued','running') do nothing
    returning id
  ) select count(*)::int from inserted;
$$;

create function public.claim_sync_jobs(p_limit int default 3, p_lease_seconds int default 120)
returns setof public.sync_jobs language plpgsql set search_path = '' as $$
begin
  update public.sync_jobs j
  set status=case when attempts < max_attempts then 'queued' else 'failed' end,
      finished_at=case when attempts >= max_attempts then now() end,
      next_attempt_at=now(), lease_until=null, updated_at=now(), last_error='Bail expiré'
  where j.id in (
    select id from public.sync_jobs where status='running' and lease_until <= now()
    for update skip locked
  );

  return query
  with pending as (
    select id from public.sync_jobs
    where status='queued' and next_attempt_at <= now() and attempts < max_attempts
    order by next_attempt_at,created_at,id limit greatest(0,p_limit)
    for update skip locked
  )
  update public.sync_jobs j set status='running', attempts=j.attempts+1,
    started_at=now(), updated_at=now(), lease_until=now()+make_interval(secs=>greatest(1,p_lease_seconds))
  from pending where j.id=pending.id returning j.*;
end;
$$;
revoke execute on function public.enqueue_sync_jobs(uuid,text,text), public.claim_sync_jobs(int,int) from public,anon,authenticated;
grant execute on function public.enqueue_sync_jobs(uuid,text,text), public.claim_sync_jobs(int,int) to service_role;
