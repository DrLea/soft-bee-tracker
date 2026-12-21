-- migration: live tracker rpcs with row locks
-- purpose: make start / pause / resume / finish / discard / restart atomic so the
--   website and extension cannot race into two active timers or invalid transitions.
-- affected objects:
--   - cleanup of duplicate active live rows (safety before unique index)
--   - unique index public.trackers_one_active_live_per_user_idx
--   - private.live_banked_minutes(public.trackers, timestamptz, text)
--   - public.start_live_tracker, pause_live_tracker, resume_live_tracker,
--     finish_live_tracker, discard_live_tracker, restart_live_tracker
-- special risks:
--   - destructive-ish: older duplicate active timers per user are finished so the
--     unique index can be created. newest active row is kept.
--   - signed-in users cannot insert or update live columns, or delete a running
--     or paused timer, except through these rpcs. enforced by
--     guard_tracker_write_live in 20261202190500_guard_tracker_live_writes.sql,
--     which sets tracker.live_write around each rpc write.
--   - security invoker: rls still applies on the underlying table writes.

-- safety: keep the newest active live tracker per user; finish older duplicates.
with ranked as (
  select
    t.id,
    row_number() over (
      partition by t.user_id
      order by t.created_at desc, t.id desc
    ) as rn
  from public.trackers t
  where t.is_live
    and t.live_status in ('start', 'pause')
)
update public.trackers t
set
  live_status = 'finish',
  start_live_date = null
from ranked r
where t.id = r.id
  and r.rn > 1;

create unique index trackers_one_active_live_per_user_idx
  on public.trackers (user_id)
  where is_live and live_status in ('start', 'pause');

comment on index public.trackers_one_active_live_per_user_idx is
  'at most one running or paused live timer per user';

-- banked minutes: floor for pause, round for finish — matches src/lib/tracker/live-tracker.ts
create or replace function private.live_banked_minutes(
  tracker public.trackers,
  at_time timestamptz,
  round_mode text
)
returns integer
language plpgsql
immutable
set search_path = ''
as $$
declare
  total_seconds integer;
begin
  total_seconds := tracker.live_duration_minutes * 60;

  if tracker.live_status = 'start' and tracker.start_live_date is not null then
    total_seconds := total_seconds
      + greatest(
          0,
          floor(extract(epoch from (at_time - tracker.start_live_date)))::integer
        );
  end if;

  if round_mode = 'round' then
    return round(total_seconds / 60.0)::integer;
  end if;

  return floor(total_seconds / 60.0)::integer;
end;
$$;

comment on function private.live_banked_minutes(public.trackers, timestamptz, text) is
  'elapsed live minutes: floor for pause, round for finish';

revoke all on function private.live_banked_minutes(public.trackers, timestamptz, text) from public, anon;
-- security invoker live rpcs call this helper as the signed-in user
grant execute on function private.live_banked_minutes(public.trackers, timestamptz, text) to authenticated;

create or replace function public.start_live_tracker(
  target_project_id uuid,
  target_description text default null
)
returns public.trackers
language plpgsql
security invoker
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  active_id uuid;
  started_at timestamptz := pg_catalog.now();
  entry_date date := (started_at at time zone 'Etc/GMT-2')::date;
  created public.trackers;
begin
  if caller_id is null then
    raise exception 'authentication required'
      using errcode = 'insufficient_privilege', hint = 'tracker_live.auth_required';
  end if;

  if target_description is not null and char_length(target_description) > 500 then
    raise exception 'description can be at most 500 characters'
      using errcode = 'check_violation', hint = 'tracker_live.description_too_long';
  end if;

  -- lock any existing active timer for this user before insert
  select t.id
  into active_id
  from public.trackers t
  where t.user_id = caller_id
    and t.is_live
    and t.live_status in ('start', 'pause')
  order by t.created_at desc
  limit 1
  for update;

  if active_id is not null then
    raise exception 'stop the running timer first'
      using errcode = 'unique_violation', hint = 'tracker_live.already_active';
  end if;

  begin
    insert into public.trackers (
      date,
      description,
      duration_minutes,
      project_id,
      user_id,
      is_live,
      live_status,
      live_duration_minutes,
      start_live_date
    )
    values (
      entry_date,
      nullif(btrim(target_description), ''),
      0,
      target_project_id,
      caller_id,
      true,
      'start',
      0,
      started_at
    )
    returning * into created;
  exception
    when unique_violation then
      raise exception 'stop the running timer first'
        using errcode = 'unique_violation', hint = 'tracker_live.already_active';
  end;

  return created;
end;
$$;

comment on function public.start_live_tracker(uuid, text) is
  'start a live timer; fails if the caller already has one active';

create or replace function public.pause_live_tracker(target_tracker_id uuid)
returns public.trackers
language plpgsql
security invoker
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  locked public.trackers;
  updated public.trackers;
  banked integer;
  at_time timestamptz := pg_catalog.now();
begin
  if caller_id is null then
    raise exception 'authentication required'
      using errcode = 'insufficient_privilege', hint = 'tracker_live.auth_required';
  end if;

  select t.*
  into locked
  from public.trackers t
  where t.id = target_tracker_id
    and t.user_id = caller_id
    and t.is_live
    and t.live_status in ('start', 'pause')
  for update;

  if locked.id is null then
    raise exception 'this timer is no longer active'
      using errcode = 'no_data_found', hint = 'tracker_live.not_active';
  end if;

  if locked.live_status is distinct from 'start' then
    raise exception 'this timer is not running'
      using errcode = 'check_violation', hint = 'tracker_live.not_running';
  end if;

  banked := private.live_banked_minutes(locked, at_time, 'floor');

  update public.trackers t
  set
    live_status = 'pause',
    live_duration_minutes = banked,
    start_live_date = null
  where t.id = locked.id
  returning * into updated;

  return updated;
end;
$$;

comment on function public.pause_live_tracker(uuid) is
  'pause a running live timer after locking the row';

create or replace function public.resume_live_tracker(target_tracker_id uuid)
returns public.trackers
language plpgsql
security invoker
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  locked public.trackers;
  updated public.trackers;
  at_time timestamptz := pg_catalog.now();
begin
  if caller_id is null then
    raise exception 'authentication required'
      using errcode = 'insufficient_privilege', hint = 'tracker_live.auth_required';
  end if;

  select t.*
  into locked
  from public.trackers t
  where t.id = target_tracker_id
    and t.user_id = caller_id
    and t.is_live
    and t.live_status in ('start', 'pause')
  for update;

  if locked.id is null then
    raise exception 'this timer is no longer active'
      using errcode = 'no_data_found', hint = 'tracker_live.not_active';
  end if;

  if locked.live_status is distinct from 'pause' then
    raise exception 'this timer is not paused'
      using errcode = 'check_violation', hint = 'tracker_live.not_paused';
  end if;

  update public.trackers t
  set
    live_status = 'start',
    start_live_date = at_time
  where t.id = locked.id
  returning * into updated;

  return updated;
end;
$$;

comment on function public.resume_live_tracker(uuid) is
  'resume a paused live timer after locking the row';

create or replace function public.finish_live_tracker(
  target_tracker_id uuid,
  target_project_id uuid,
  target_date date,
  target_description text,
  target_duration_minutes integer
)
returns public.trackers
language plpgsql
security invoker
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  locked public.trackers;
  updated public.trackers;
  banked integer;
  at_time timestamptz := pg_catalog.now();
begin
  if caller_id is null then
    raise exception 'authentication required'
      using errcode = 'insufficient_privilege', hint = 'tracker_live.auth_required';
  end if;

  if target_description is not null and char_length(target_description) > 500 then
    raise exception 'description can be at most 500 characters'
      using errcode = 'check_violation', hint = 'tracker_live.description_too_long';
  end if;

  if target_duration_minutes is null
    or target_duration_minutes <= 0
    or target_duration_minutes > 24 * 60 then
    raise exception 'duration must be between 1 and 1440 minutes'
      using errcode = 'check_violation', hint = 'tracker_live.invalid_duration';
  end if;

  select t.*
  into locked
  from public.trackers t
  where t.id = target_tracker_id
    and t.user_id = caller_id
    and t.is_live
    and t.live_status in ('start', 'pause')
  for update;

  if locked.id is null then
    raise exception 'this timer is no longer active'
      using errcode = 'no_data_found', hint = 'tracker_live.not_active';
  end if;

  banked := private.live_banked_minutes(locked, at_time, 'round');

  update public.trackers t
  set
    live_status = 'finish',
    live_duration_minutes = banked,
    start_live_date = null,
    project_id = target_project_id,
    date = target_date,
    description = nullif(btrim(coalesce(target_description, '')), ''),
    duration_minutes = target_duration_minutes
  where t.id = locked.id
  returning * into updated;

  return updated;
end;
$$;

comment on function public.finish_live_tracker(uuid, uuid, date, text, integer) is
  'stop a live timer and save the confirmed entry after locking the row';

create or replace function public.discard_live_tracker(target_tracker_id uuid)
returns public.trackers
language plpgsql
security invoker
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  locked public.trackers;
  updated public.trackers;
begin
  if caller_id is null then
    raise exception 'authentication required'
      using errcode = 'insufficient_privilege', hint = 'tracker_live.auth_required';
  end if;

  select t.*
  into locked
  from public.trackers t
  where t.id = target_tracker_id
    and t.user_id = caller_id
    and t.is_live
    and t.live_status in ('start', 'pause')
  for update;

  if locked.id is null then
    raise exception 'this timer is no longer active'
      using errcode = 'no_data_found', hint = 'tracker_live.not_active';
  end if;

  -- continued entry: keep the saved duration, drop time since resume
  if locked.duration_minutes > 0 then
    update public.trackers t
    set
      live_status = 'finish',
      live_duration_minutes = locked.duration_minutes,
      start_live_date = null
    where t.id = locked.id
    returning * into updated;

    return updated;
  end if;

  delete from public.trackers t
  where t.id = locked.id;

  return locked;
end;
$$;

comment on function public.discard_live_tracker(uuid) is
  'discard a live timer; deletes a brand-new timer, otherwise restores the saved duration';

create or replace function public.restart_live_tracker(target_tracker_id uuid)
returns public.trackers
language plpgsql
security invoker
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  target public.trackers;
  active_id uuid;
  updated public.trackers;
  at_time timestamptz := pg_catalog.now();
begin
  if caller_id is null then
    raise exception 'authentication required'
      using errcode = 'insufficient_privilege', hint = 'tracker_live.auth_required';
  end if;

  select t.*
  into target
  from public.trackers t
  where t.id = target_tracker_id
    and t.user_id = caller_id
  for update;

  if target.id is null then
    raise exception 'this timer is no longer active'
      using errcode = 'no_data_found', hint = 'tracker_live.not_active';
  end if;

  -- running and paused rows keep elapsed time in live_duration_minutes and start_live_date.
  -- copying duration_minutes and resetting the start would drop that banked time.
  if target.live_status in ('start', 'pause') then
    raise exception 'only a finished entry can be continued'
      using errcode = 'check_violation', hint = 'tracker_live.not_finished';
  end if;

  select t.id
  into active_id
  from public.trackers t
  where t.user_id = caller_id
    and t.is_live
    and t.live_status in ('start', 'pause')
    and t.id is distinct from target_tracker_id
  order by t.created_at desc
  limit 1
  for update;

  if active_id is not null then
    raise exception 'stop the running timer first'
      using errcode = 'unique_violation', hint = 'tracker_live.already_active';
  end if;

  begin
    update public.trackers t
    set
      is_live = true,
      live_status = 'start',
      live_duration_minutes = target.duration_minutes,
      start_live_date = at_time
    where t.id = target.id
    returning * into updated;
  exception
    when unique_violation then
      raise exception 'stop the running timer first'
        using errcode = 'unique_violation', hint = 'tracker_live.already_active';
  end;

  return updated;
end;
$$;

comment on function public.restart_live_tracker(uuid) is
  'continue a finished or saved entry as a live timer; fails if that row is still running or paused, or if another timer is already active';

revoke all on function public.start_live_tracker(uuid, text) from public, anon;
revoke all on function public.pause_live_tracker(uuid) from public, anon;
revoke all on function public.resume_live_tracker(uuid) from public, anon;
revoke all on function public.finish_live_tracker(uuid, uuid, date, text, integer) from public, anon;
revoke all on function public.discard_live_tracker(uuid) from public, anon;
revoke all on function public.restart_live_tracker(uuid) from public, anon;

grant execute on function public.start_live_tracker(uuid, text) to authenticated;
grant execute on function public.pause_live_tracker(uuid) to authenticated;
grant execute on function public.resume_live_tracker(uuid) to authenticated;
grant execute on function public.finish_live_tracker(uuid, uuid, date, text, integer) to authenticated;
grant execute on function public.discard_live_tracker(uuid) to authenticated;
grant execute on function public.restart_live_tracker(uuid) to authenticated;
