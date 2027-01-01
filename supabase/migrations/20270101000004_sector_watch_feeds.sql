create table public.js_watch_jobs(id bigint primary key, channel text not null, created_at timestamptz not null default now());
create table public.js_watch_feeds(channel text primary key, current_feed text, previous_feed text, collected timestamptz, prior timestamptz, attempted timestamptz not null, status text not null);
create table public.js_watch_ticket(ticket uuid primary key default gen_random_uuid(), created_at timestamptz not null default now());
alter table public.js_watch_jobs enable row level security;
alter table public.js_watch_feeds enable row level security;
alter table public.js_watch_ticket enable row level security;
revoke all on public.js_watch_jobs,public.js_watch_feeds,public.js_watch_ticket from public,anon,authenticated;
grant select,insert,update on public.js_watch_feeds to service_role;
grant select,delete on public.js_watch_ticket to service_role;

create function public.js_watch_collect() returns void language plpgsql security invoker set search_path='' as $$
declare ch text;
begin
  foreach ch in array array['UC5F7T3y7PF_1A3JvHfgm5rQ','UCNMg6XDhRZI2QzL4pWOvP_w','UCbBVRJq3H6yRvC9G6xBLJZw','UCloqTh1nPpW13LCntQglS-Q','UCK59dYVs3Wgwoe73nDTH6jw','UCgptopR4NtJZKTkzn8xZiWg','UCAlvUrLpJk5AKokAvdoH7yQ','UCxGbik5qv_Vf5ZAItQWwKhQ','UCAePGZrBYyBqJwectxazAEA','UCQk7fWv15ChjMJLCRVmtApw','UCTl3QQTvqHFjurroKxexy2Q','UCtInrnU3QbWqFGsdKT1GZtg','UC6n8I1UDTKP1IWjQMg6_TwA','UCuTaETsuCOkJ0H_GAztWt0Q','UCL0iAkpqV5YaIVG7xkDtS4Q','UCblfuW_4rakIf2h6aqANefA','UCRp-ewi7knuyLIbPmigPdEw','UC39Hz9mYEphqpVvaoJjX8AQ','UCUq8JEJ0_NV_izL0xth4IiA','UCgxg48_pay4R67s-7WOgWFA'] loop
    insert into public.js_watch_jobs(id,channel) values(net.http_get(url:='https://www.youtube.com/feeds/videos.xml?channel_id='||ch,timeout_milliseconds:=20000),ch);
  end loop;
end;
$$;
create function public.js_watch_store() returns void language plpgsql security invoker set search_path='' as $$
declare item record;
begin
 for item in select j.id,j.channel,j.created_at,r.status_code,case when r.status_code=200 and length(r.content)<500000 and strpos(r.content,'<yt:channelId>'||j.channel||'</yt:channelId>')>0 and strpos(r.content,'<entry>')>0 then r.content end as feed
 from public.js_watch_jobs j left join net._http_response r on r.id=j.id
 where r.id is not null or j.created_at<now()-interval '4 minutes' order by j.created_at loop
   insert into public.js_watch_feeds as f(channel,current_feed,collected,attempted,status)
   values(item.channel,item.feed,case when item.feed is not null then item.created_at end,item.created_at,case when item.feed is null then 'indisponible' else 'ok' end)
   on conflict(channel) do update set
    previous_feed=case when excluded.current_feed is not null then f.current_feed else f.previous_feed end,
    prior=case when excluded.current_feed is not null then f.collected else f.prior end,
    current_feed=coalesce(excluded.current_feed,f.current_feed),collected=coalesce(excluded.collected,f.collected),
    attempted=excluded.attempted,status=excluded.status where excluded.attempted>f.attempted;
   delete from public.js_watch_jobs where id=item.id;
 end loop;
 update public.js_watch_feeds set previous_feed=null,prior=null where prior<now()-interval '14 days';
 update public.js_watch_feeds set current_feed=null,collected=null where collected<now()-interval '14 days';
end;
$$;
revoke all on function public.js_watch_collect(),public.js_watch_store() from public,anon,authenticated;

