create table public.js_editorial_ideas (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 author uuid references public.profiles(id) on delete set null,
 source_id uuid references public.social_posts(id) on delete set null,
 message text not null check (length(trim(message)) between 1 and 1500),
 status text not null default 'received' check (status in ('received','working','planned','later','done')),
 reply text not null default '' check (length(reply)<=1500),
 responder uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 revision integer not null default 1
);
alter table public.js_editorial_ideas enable row level security;
revoke all on public.js_editorial_ideas from public, anon, authenticated;
grant select,insert,update on public.js_editorial_ideas to service_role;
create index js_ideas_tenant_time on public.js_editorial_ideas(tenant_id,updated_at desc);
create index js_ideas_status on public.js_editorial_ideas(status,updated_at desc);
