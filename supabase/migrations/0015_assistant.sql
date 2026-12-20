create table public.assistant_daily_usage (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null,
  usage_date date not null default current_date,
  request_count int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (tenant_id,user_id,usage_date)
);
create table public.assistant_conversations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null, title text,
  created_at timestamptz default now(), updated_at timestamptz default now(),
  unique (id,tenant_id)
);
create table public.assistant_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null, tenant_id uuid not null,
  role text not null check (role in ('user','assistant')),
  content text not null, payload jsonb, created_at timestamptz default now(),
  foreign key (conversation_id,tenant_id) references public.assistant_conversations(id,tenant_id) on delete cascade
);
create index assistant_messages_thread on public.assistant_messages(conversation_id,tenant_id,created_at);
alter table public.assistant_daily_usage enable row level security;
alter table public.assistant_conversations enable row level security;
alter table public.assistant_messages enable row level security;

revoke all on public.assistant_daily_usage, public.assistant_conversations, public.assistant_messages from public, anon, authenticated;
grant select on public.assistant_daily_usage to authenticated;
grant select,insert on public.assistant_conversations, public.assistant_messages to authenticated;

create policy usage_owner on public.assistant_daily_usage for select to authenticated
using (user_id = auth.uid() and (public.is_tenant_member(tenant_id) or public.is_agency_admin()));
create policy conversation_owner on public.assistant_conversations for all to authenticated
using (user_id = auth.uid() and (public.is_tenant_member(tenant_id) or public.is_agency_admin()));
-- The parent is itself filtered by conversation_owner, including on insert.
create policy message_owner on public.assistant_messages for all to authenticated
using (exists (select 1 from public.assistant_conversations c
  where c.id = assistant_messages.conversation_id and c.tenant_id = assistant_messages.tenant_id
  and c.user_id = auth.uid()));

create function public.consume_assistant_quota(p_tenant_id uuid, p_limit int)
returns table(allowed boolean, remaining int)
language sql security definer set search_path = '' as $$
  with consumed as (
    insert into public.assistant_daily_usage as u (tenant_id,user_id,request_count)
    select p_tenant_id,auth.uid(),1
    where p_limit > 0 and auth.uid() is not null
      and (public.is_tenant_member(p_tenant_id) or public.is_agency_admin())
    on conflict (tenant_id,user_id,usage_date) do update
      set request_count = u.request_count + 1, updated_at = now()
      where u.request_count < p_limit
    returning request_count
  )
  select count(*) > 0, coalesce(p_limit - max(request_count),0) from consumed;
$$;
revoke all on function public.consume_assistant_quota(uuid,int) from public,anon;
grant execute on function public.consume_assistant_quota(uuid,int) to authenticated;
