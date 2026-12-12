-- OPTIONAL (not set up). Only needed for an exact 8:00 delivery.
-- Today the 8am brief runs from Vercel Cron (vercel.json, 00:00 UTC, lands 8:00-8:59 MYT).
-- If you ever run this, remove the brief-8am entry from vercel.json or you get two briefs.
-- Replace PASTE_CRON_SECRET_HERE with CRON_SECRET before running. Never commit the real value.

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
