-- 8:00am Malaysia (00:00 UTC) materials brief → Telegram.
-- Supabase pg_cron fires on the minute; pg_net calls the Vercel route.
-- Before running: replace PASTE_CRON_SECRET_HERE with the CRON_SECRET value
-- (same as in Vercel / your local .env). Don't commit the real value.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- re-running this file replaces the old schedule instead of adding a second one
select cron.unschedule('homicare-8am-brief')
where exists (select 1 from cron.job where jobname = 'homicare-8am-brief');

select cron.schedule(
  'homicare-8am-brief',
  '0 0 * * *',
  $$
  select net.http_get(
    url := 'https://homicare.vercel.app/api/brief-8am',
    headers := jsonb_build_object('Authorization', 'Bearer PASTE_CRON_SECRET_HERE'),
    timeout_milliseconds := 60000
  );
  $$
);

-- Check it:   select jobname, schedule, active from cron.job;
-- Last runs:  select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;
