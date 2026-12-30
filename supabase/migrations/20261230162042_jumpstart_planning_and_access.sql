create table public.js_planning (
 id uuid primary key,
 tenant_id uuid not null references public.tenants(id),
 title text not null,
 caption text not null,
 media text not null,
 targets jsonb not null,
 state text not null check (state in ('draft','review','scheduled','running','done','attention','cancelled')),
 due timestamptz not null,
 editor uuid not null,
 rev integer not null default 1,
 changed timestamptz not null default now()
);
alter table public.js_planning enable row level security;
revoke all on public.js_planning from public, anon, authenticated;
grant select,insert,update on public.js_planning to service_role;
create index js_due on public.js_planning(due) where state='scheduled';
alter table public.js_planning add column kind text not null default 'post' check(kind in ('post','reel'));
alter table public.js_planning drop constraint js_planning_state_check;
alter table public.js_planning add constraint js_planning_state_check check(state in ('draft','review','scheduled','running','processing','done','attention','cancelled'));
create table public.js_publish_access(
 account_id uuid primary key references public.social_accounts(id) on delete cascade,
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 external_id text not null, platform text not null, permission text not null,
 granted_at timestamptz not null default now()
);
create table public.js_dispatch_ticket (
 ticket uuid primary key default gen_random_uuid(), created_at timestamptz not null default now()
);
alter table public.js_publish_access enable row level security;
alter table public.js_dispatch_ticket enable row level security;
revoke all on public.js_publish_access,public.js_dispatch_ticket from public,anon,authenticated;
grant select,insert,update,delete on public.js_publish_access to service_role;
grant select,delete on public.js_dispatch_ticket to service_role;
create index js_processing on public.js_planning(due) where state='processing';
