alter table public.js_watch_public add column sector integer check (sector between 0 and 9), add column tip text check(length(tip)<=450);
create index js_watch_order on public.js_watch_public(network, published desc);
select cron.schedule('js-watch-instagram','0 6 * * 1,3,5','select public.js_watch_instagram()');

