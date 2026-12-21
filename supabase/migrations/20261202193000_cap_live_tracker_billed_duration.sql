-- migration: cap billed live duration at elapsed time
-- purpose: finish_live_tracker stored the caller's duration whenever it was
--   between 1 and 1440 minutes. it already computes banked elapsed minutes, but
--   it never compared the billed value to that total, so a short timer could be
--   saved as a full day.
-- affected objects:
--   - public.finish_live_tracker(uuid, uuid, date, text, integer)
-- special risks:
--   - a confirmed duration may still be shorter than the elapsed timer.
--   - a run that rounds to 0 minutes can still be saved as 1 minute, matching
--     the client minimum.
--   - a duration above the elapsed total fails with
--     tracker_live.duration_exceeds_elapsed.

-- security invoker stays: project membership and ownership still come from rls.
-- matches 20261202190500 and rejects a billed duration above the elapsed timer.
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

  -- the caller confirms the billed minutes and may shorten them. they cannot
  -- bill more than the timer has run. a run under 30 seconds rounds to 0, and
  -- the saved entry still allows the 1 minute minimum.
  if target_duration_minutes > greatest(banked, 1) then
    raise exception 'duration cannot be longer than the elapsed timer'
      using errcode = 'check_violation', hint = 'tracker_live.duration_exceeds_elapsed';
  end if;

  perform pg_catalog.set_config('tracker.live_write', 'true', true);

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

  perform pg_catalog.set_config('tracker.live_write', 'false', true);

  return updated;
end;
$$;

comment on function public.finish_live_tracker(uuid, uuid, date, text, integer) is
  'stop a live timer and save a confirmed duration that does not exceed the elapsed time';
