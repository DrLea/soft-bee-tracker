-- migration: gate create_invoice like every other write
-- purpose: public.create_invoice is security definer, so it skips rls, including the
--   restrictive "require secure session" policy. a blocked manager or admin with an
--   unexpired token could still create invoices. it now applies private.is_secure() itself
--   and also refuses bot accounts.
-- affected objects: function public.create_invoice(uuid, date, date) (replaced: same body
--   as 20261130231000_create_invoices.sql plus the gate; grants are unchanged)
-- special risks: none to data. callers that are blocked or bots now get
--   insufficient_privilege.

-- security definer justification: unchanged from 20261130231000_create_invoices.sql
create or replace function public.create_invoice(
  target_project_id uuid,
  period_start date,
  period_end date
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id  uuid    := (select auth.uid());
  issue_dt   date;
  inv_id     uuid    := pg_catalog.gen_random_uuid();
  inv_number text;
  proj_name  text;
  client_nm  text;
  issuer_nm  text;
  issuer_em  text;
  entry_count   int;
  missing_names text;
  inv_total     numeric(12, 2);
  linked_count  int;
begin
  if caller_id is null then
    raise exception 'authentication required'
      using errcode = 'insufficient_privilege';
  end if;

  -- security definer skips rls, so the session gate is repeated here: blocked users,
  -- revoked bots and bots are refused before anything is read or written
  if not (select private.is_secure()) or (select private.is_bot()) then
    raise exception 'permission denied: this account cannot create invoices'
      using errcode = 'insufficient_privilege';
  end if;

  -- admin, or a manager/admin who is responsible for the project or assigned to it
  if not (
    coalesce((select private.jwt_role()) = 'admin', false)
    or (
      coalesce((select private.is_manager_or_admin()), false)
      and coalesce((select private.is_project_manager(target_project_id)), false)
    )
  ) then
    raise exception 'permission denied: only admins and managers of this project may create invoices'
      using errcode = 'insufficient_privilege';
  end if;

  if period_start > period_end then
    raise exception 'period_start must not be later than period_end'
      using errcode = 'check_violation';
  end if;

  -- under read committed a concurrent invoice commits, then this where is
  -- evaluated again, so rows it just linked no longer match invoice_id is null.
  -- drop if exists would notice on every call; the table is only there after a
  -- previous call in this same transaction
  if to_regclass('pg_temp._invoice_entries') is not null then
    drop table pg_temp._invoice_entries;
  end if;

  create temp table _invoice_entries on commit drop as
  select t.id, t.user_id, t.duration_minutes
  from public.trackers t
  where t.project_id = target_project_id
    and t.status = 'approved'
    and t.invoice_id is null
    and t.date between period_start and period_end
    and t.duration_minutes > 0
    and not (t.is_live and t.live_status in ('start', 'pause'))
  for update;

  get diagnostics entry_count = row_count;

  -- plpgsql_check does not retain the temp table above (it is gone after commit).
  -- this string is a check-time column list and does nothing when the function runs.
  -- keep it after get diagnostics: perform would replace entry_count's row_count.
  perform 'PRAGMA:TABLE: pg_temp._invoice_entries(id uuid, user_id uuid, duration_minutes integer)';

  if entry_count = 0 then
    raise exception 'no approved time entries to invoice for this period'
      using errcode = 'no_data_found';
  end if;

  -- null (unset) and 0 (deliberately unpaid) are both not a client billing rate.
  -- a member has one project_rates row, created with the membership.
  select string_agg(missing.name, ', ' order by missing.name)
  into missing_names
  from (
    select distinct private.person_display_name(u.first_name, u.last_name, u.email) as name
    from pg_temp._invoice_entries e
    join public.users u on u.id = e.user_id
    where not exists (
      select 1
      from public.project_rates pr
      where pr.project_id = target_project_id
        and pr.user_id = e.user_id
        and pr.rate > 0
    )
  ) missing;

  if missing_names is not null then
    raise exception 'a client billing rate is missing for: %', missing_names
      using errcode = 'no_data_found';
  end if;

  select p.name, p.client
  into proj_name, client_nm
  from public.projects p
  where p.id = target_project_id;

  select private.person_display_name(u.first_name, u.last_name, u.email), u.email
  into issuer_nm, issuer_em
  from public.users u
  where u.id = caller_id;

  -- issue date uses the company timezone (UTC+2 = Etc/GMT-2)
  issue_dt   := (pg_catalog.now() at time zone 'Etc/GMT-2')::date;
  inv_number := 'INV-' || to_char(issue_dt, 'YYYY') || '-'
                || pg_catalog.lpad(pg_catalog.nextval('public.invoice_number_seq')::text, 4, '0');

  select coalesce(sum(pg_catalog.round(agg.total_minutes * pr.rate / 60, 2)), 0)
  into inv_total
  from (
    select e.user_id, sum(e.duration_minutes) as total_minutes
    from pg_temp._invoice_entries e
    group by e.user_id
  ) agg
  join public.project_rates pr
    on pr.project_id = target_project_id and pr.user_id = agg.user_id;

  perform pg_catalog.set_config('invoice.creating', 'true', true);

  insert into public.invoices (
    id, number, issue_date,
    project_id, project_name, client_name,
    period_start, period_end,
    issuer_id, issuer_name, issuer_email,
    currency, total
  ) values (
    inv_id, inv_number, issue_dt,
    target_project_id, proj_name, client_nm,
    period_start, period_end,
    caller_id, coalesce(issuer_nm, ''), coalesce(issuer_em, ''),
    'USD', inv_total
  );

  -- one line per developer: project_rates has a single client rate per member,
  -- snapshotted here so a later rate change does not rewrite the invoice.
  insert into public.invoice_lines (
    invoice_id, user_id, developer_name,
    minutes, hours, billing_rate, amount
  )
  select
    inv_id,
    agg.user_id,
    private.person_display_name(u.first_name, u.last_name, u.email),
    agg.total_minutes,
    pg_catalog.round(agg.total_minutes::numeric / 60, 4),
    pr.rate,
    pg_catalog.round(agg.total_minutes * pr.rate / 60, 2)
  from (
    select e.user_id, sum(e.duration_minutes)::integer as total_minutes
    from pg_temp._invoice_entries e
    group by e.user_id
  ) agg
  join public.users u on u.id = agg.user_id
  join public.project_rates pr
    on pr.project_id = target_project_id and pr.user_id = agg.user_id
  order by 3;

  update public.trackers
  set invoice_id = inv_id
  where id in (select id from pg_temp._invoice_entries)
    and invoice_id is null;

  get diagnostics linked_count = row_count;

  if linked_count <> entry_count then
    raise exception 'invoice link count mismatch: expected %, got %', entry_count, linked_count
      using errcode = 'data_exception';
  end if;

  if to_regclass('pg_temp._invoice_entries') is not null then
    drop table pg_temp._invoice_entries;
  end if;
  perform pg_catalog.set_config('invoice.creating', 'false', true);

  return inv_id;
end;
$$;
