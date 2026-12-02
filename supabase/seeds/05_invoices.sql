-- seed: local development invoices
-- closed months of approved time on website redesign and mobile app, snapshotted
-- the same way public.create_invoice prices a line: one row per developer,
-- amount = round(minutes * rate / 60, 2). dates follow the reset day.
-- the current month (04_crew.sql) stays unbilled, and one approved mobile app
-- entry from last month is left off its invoice, so a manager can still create one.
-- internal operations is omitted: its rate is 0, which is not billable.
-- seeds run without a jwt, so the tracker guards treat these writes as trusted.
-- the invoice number sequence is advanced so the next create_invoice does not
-- reuse inv-yyyy-0001.

create temporary table seed_invoice_work (
  invoice_id uuid not null,
  tracker_id uuid not null,
  project_id uuid not null,
  user_id uuid not null,
  period_start date not null,
  period_end date not null,
  issue_date date not null,
  number_seq integer not null,
  day_offset integer not null,
  description text not null,
  minutes integer not null
);

insert into seed_invoice_work (
  invoice_id,
  tracker_id,
  project_id,
  user_id,
  period_start,
  period_end,
  issue_date,
  number_seq,
  day_offset,
  description,
  minutes
)
select
  work.invoice_id,
  work.tracker_id,
  work.project_id,
  work.user_id,
  case when work.period = 'older' then calendar.older_start else calendar.recent_start end,
  case when work.period = 'older' then calendar.older_end else calendar.recent_end end,
  case when work.period = 'older' then calendar.recent_start else calendar.current_start end,
  work.number_seq,
  work.day_offset,
  work.description,
  work.minutes
from (
  values
    -- website redesign, two months ago: wim 8h @ 45 = 360.00, iryna 8h @ 40 = 320.00
    ('older', '00000000-0000-0000-0000-000000000c01'::uuid, 1, '00000000-0000-0000-0000-000000000f01'::uuid, '00000000-0000-0000-0000-000000000b01'::uuid, '00000000-0000-0000-0000-000000000a03'::uuid, 2, 'Homepage rebuild', 480),
    ('older', '00000000-0000-0000-0000-000000000c01'::uuid, 1, '00000000-0000-0000-0000-000000000f02'::uuid, '00000000-0000-0000-0000-000000000b01'::uuid, '00000000-0000-0000-0000-000000000a04'::uuid, 4, 'Component library', 240),
    ('older', '00000000-0000-0000-0000-000000000c01'::uuid, 1, '00000000-0000-0000-0000-000000000f03'::uuid, '00000000-0000-0000-0000-000000000b01'::uuid, '00000000-0000-0000-0000-000000000a04'::uuid, 9, 'Responsive header', 240),
    -- website redesign, previous month: wim 8h @ 45 = 360.00, iryna 10h @ 40 = 400.00
    ('recent', '00000000-0000-0000-0000-000000000c02'::uuid, 2, '00000000-0000-0000-0000-000000000f04'::uuid, '00000000-0000-0000-0000-000000000b01'::uuid, '00000000-0000-0000-0000-000000000a03'::uuid, 1, 'Portal auth', 240),
    ('recent', '00000000-0000-0000-0000-000000000c02'::uuid, 2, '00000000-0000-0000-0000-000000000f05'::uuid, '00000000-0000-0000-0000-000000000b01'::uuid, '00000000-0000-0000-0000-000000000a03'::uuid, 8, 'Customer dashboard', 240),
    ('recent', '00000000-0000-0000-0000-000000000c02'::uuid, 2, '00000000-0000-0000-0000-000000000f06'::uuid, '00000000-0000-0000-0000-000000000b01'::uuid, '00000000-0000-0000-0000-000000000a04'::uuid, 3, 'Checkout layout', 360),
    ('recent', '00000000-0000-0000-0000-000000000c02'::uuid, 2, '00000000-0000-0000-0000-000000000f07'::uuid, '00000000-0000-0000-0000-000000000b01'::uuid, '00000000-0000-0000-0000-000000000a04'::uuid, 12, 'Design review fixes', 240),
    -- mobile app, previous month: wim 4h @ 50 = 200.00, iryna 3h @ 40 = 120.00
    ('recent', '00000000-0000-0000-0000-000000000c03'::uuid, 3, '00000000-0000-0000-0000-000000000f08'::uuid, '00000000-0000-0000-0000-000000000b02'::uuid, '00000000-0000-0000-0000-000000000a03'::uuid, 5, 'Push notifications', 240),
    ('recent', '00000000-0000-0000-0000-000000000c03'::uuid, 3, '00000000-0000-0000-0000-000000000f09'::uuid, '00000000-0000-0000-0000-000000000b02'::uuid, '00000000-0000-0000-0000-000000000a04'::uuid, 6, 'Onboarding screens', 180)
) as work (
  period,
  invoice_id,
  number_seq,
  tracker_id,
  project_id,
  user_id,
  day_offset,
  description,
  minutes
)
cross join (
  select
    (date_trunc('month', current_date) - interval '2 months')::date as older_start,
    ((date_trunc('month', current_date) - interval '1 month')::date - 1) as older_end,
    (date_trunc('month', current_date) - interval '1 month')::date as recent_start,
    (date_trunc('month', current_date)::date - 1) as recent_end,
    date_trunc('month', current_date)::date as current_start
) as calendar;

do $$
begin
  if exists (
    select 1
    from seed_invoice_work work
    where work.period_start + work.day_offset > work.period_end
      or work.day_offset < 0
  ) then
    raise exception 'invoice seed entry falls outside its billing period';
  end if;

  if exists (
    select 1
    from seed_invoice_work work
    left join public.project_rates rate
      on rate.project_id = work.project_id
      and rate.user_id = work.user_id
      and rate.rate > 0
    where rate.user_id is null
  ) then
    raise exception 'invoice seed references a member without a billable rate';
  end if;
end $$;

create temporary table seed_invoice_lines as
select
  agg.invoice_id,
  agg.user_id,
  private.person_display_name(person.first_name, person.last_name, person.email) as developer_name,
  agg.minutes,
  round(agg.minutes::numeric / 60, 4) as hours,
  rate.rate as billing_rate,
  round(agg.minutes * rate.rate / 60, 2) as amount
from (
  select invoice_id, project_id, user_id, sum(minutes)::integer as minutes
  from seed_invoice_work
  group by invoice_id, project_id, user_id
) as agg
join public.users person on person.id = agg.user_id
join public.project_rates rate
  on rate.project_id = agg.project_id
  and rate.user_id = agg.user_id;

insert into public.invoices (
  id,
  number,
  issue_date,
  project_id,
  project_name,
  client_name,
  period_start,
  period_end,
  issuer_id,
  issuer_name,
  issuer_email,
  currency,
  total
)
select
  header.invoice_id,
  'INV-' || to_char(header.issue_date, 'YYYY') || '-' || lpad(header.number_seq::text, 4, '0'),
  header.issue_date,
  header.project_id,
  project.name,
  project.client,
  header.period_start,
  header.period_end,
  issuer.id,
  private.person_display_name(issuer.first_name, issuer.last_name, issuer.email),
  issuer.email,
  'USD',
  (
    select sum(line.amount)
    from seed_invoice_lines line
    where line.invoice_id = header.invoice_id
  )
from (
  select distinct invoice_id, project_id, period_start, period_end, issue_date, number_seq
  from seed_invoice_work
) as header
join public.projects project on project.id = header.project_id
join public.users issuer on issuer.id = '00000000-0000-0000-0000-000000000a02';

insert into public.invoice_lines (
  invoice_id,
  user_id,
  developer_name,
  minutes,
  hours,
  billing_rate,
  amount
)
select
  invoice_id,
  user_id,
  developer_name,
  minutes,
  hours,
  billing_rate,
  amount
from seed_invoice_lines
order by invoice_id, developer_name;

insert into public.trackers (
  id,
  user_id,
  project_id,
  date,
  description,
  duration_minutes,
  status,
  invoice_id,
  reviewed_by,
  reviewed_at
)
select
  tracker_id,
  user_id,
  project_id,
  period_start + day_offset,
  description,
  minutes,
  'approved',
  invoice_id,
  '00000000-0000-0000-0000-000000000a02',
  issue_date::timestamptz
from seed_invoice_work;

-- approved, but not on c03, so last month's mobile app can still be invoiced
insert into public.trackers (
  id,
  user_id,
  project_id,
  date,
  description,
  duration_minutes,
  status,
  reviewed_by,
  reviewed_at
)
select
  '00000000-0000-0000-0000-000000000f10',
  '00000000-0000-0000-0000-000000000a03',
  '00000000-0000-0000-0000-000000000b02',
  (date_trunc('month', current_date) - interval '1 month')::date + 15,
  'App store listing',
  90,
  'approved',
  '00000000-0000-0000-0000-000000000a02',
  date_trunc('month', current_date);

select setval('public.invoice_number_seq', (select max(number_seq) from seed_invoice_work));

drop table seed_invoice_lines;
drop table seed_invoice_work;
