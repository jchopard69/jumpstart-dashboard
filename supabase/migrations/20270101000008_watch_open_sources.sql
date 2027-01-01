create table public.js_watch_sources (
 handle text primary key check(handle ~ '^[a-z0-9_][a-z0-9_.]{1,29}$' and handle not like 'topic.%'),
 sector integer not null check (sector between 0 and 9),
 angle text not null check(length(angle) between 4 and 100),
 found_at timestamptz not null default now()
);
alter table public.js_watch_sources enable row level security;
revoke all on public.js_watch_sources from public,anon,authenticated;
grant select on public.js_watch_sources to service_role;

