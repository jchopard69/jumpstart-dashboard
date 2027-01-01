alter table public.js_watch_ticket add column topics boolean not null default false;
create function public.js_watch_discover() returns void language plpgsql security invoker set search_path='' as $$
declare t uuid;
begin
 insert into public.js_watch_ticket(topics) values(true) returning ticket into t;
 perform net.http_post(url:='https://dashboard.jumpstartstudio.fr/api/veille',headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||t::text),body:='{}'::jsonb,timeout_milliseconds:=60000);
end;
$$;
revoke all on function public.js_watch_discover() from public,anon,authenticated;

