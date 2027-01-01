select cron.unschedule(jobid) from cron.job where jobname in ('js-watch-youtube','js-watch-store');
create table public.js_watch_public (
  network text not null check(network in ('instagram','tiktok')),
  handle text not null check(handle ~ '^[a-zA-Z0-9._]{1,40}$'),
  post_id text not null check(post_id ~ '^[a-zA-Z0-9_-]{5,30}$'),
  title text not null check(length(title)<=240),
  kind text not null, published timestamptz not null,
  score bigint check(score>=0), prior_score bigint, prior_at timestamptz,
  observed timestamptz not null default now(), evidence text,
  primary key(network,post_id)
);
alter table public.js_watch_public enable row level security;
revoke all on public.js_watch_public from public,anon,authenticated;
grant select,insert,update,delete on public.js_watch_public to service_role;
create function public.js_watch_instagram() returns void language plpgsql security invoker set search_path='' as $$
declare t uuid;
begin
 delete from public.js_watch_ticket where created_at<now()-interval '3 minutes';
 delete from public.js_watch_public where observed<now()-interval '30 days';
 insert into public.js_watch_ticket default values returning ticket into t;
 perform net.http_post(url:='https://dashboard.jumpstartstudio.fr/api/veille',headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||t::text),body:='{}'::jsonb,timeout_milliseconds:=60000);
end;
$$;
revoke all on function public.js_watch_instagram() from public,anon,authenticated;

