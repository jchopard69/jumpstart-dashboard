alter table public.js_publish_access add column token_encrypted text not null, add column refresh_encrypted text, add column expires_at timestamptz;
select cron.schedule('js-planning-minute','* * * * *',$job$
 delete from public.js_dispatch_ticket where created_at < now()-interval '2 minutes';
 with issued as (
   insert into public.js_dispatch_ticket(created_at)
   select now() where exists (select 1 from public.js_planning where state in ('scheduled','processing') and due<=now())
   returning ticket
 )
 select net.http_post(
 url := 'https://dashboard.jumpstartstudio.fr/api/planning/dispatch',
 headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||ticket::text),
 body := '{}'::jsonb,timeout_milliseconds := 60000
 ) from issued;
$job$);
