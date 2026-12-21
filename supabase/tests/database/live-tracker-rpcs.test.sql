begin;

select plan(73);

-- returns the hint of the error a statement raises (null when it succeeds). the app
-- maps these stable keys, so tests assert them instead of message text.
create function pg_temp.error_hint(statement text)
returns text
language plpgsql
as $$
declare
  error_hint text;
begin
  execute statement;
  return null;
exception
  when others then
    get stacked diagnostics error_hint = pg_exception_hint;
    return error_hint;
end;
$$;

-- hold dynamic timer ids across role switches; grant so authenticated can read them
create temporary table live_ids (
  kind text primary key,
  id uuid not null
) on commit drop;
grant all on table live_ids to authenticated;

-- seeded: worker a03 is assigned to project b01
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000a03","role":"authenticated","user_role":"worker"}',
  true
);

-- ---------------------------------------------------------------------------
-- auth_required (no jwt sub)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{}', true);

select is(
  pg_temp.error_hint($$select public.start_live_tracker('00000000-0000-0000-0000-000000000b01', 'x')$$),
  'tracker_live.auth_required',
  'start requires authentication'
);

select is(
  pg_temp.error_hint($$select public.pause_live_tracker('00000000-0000-0000-0000-00000000e101')$$),
  'tracker_live.auth_required',
  'pause requires authentication'
);

select is(
  pg_temp.error_hint($$select public.resume_live_tracker('00000000-0000-0000-0000-00000000e101')$$),
  'tracker_live.auth_required',
  'resume requires authentication'
);

select is(
  pg_temp.error_hint($$select public.finish_live_tracker(
    '00000000-0000-0000-0000-00000000e101',
    '00000000-0000-0000-0000-000000000b01',
    current_date,
    'x',
    10
  )$$),
  'tracker_live.auth_required',
  'finish requires authentication'
);

select is(
  pg_temp.error_hint($$select public.discard_live_tracker('00000000-0000-0000-0000-00000000e101')$$),
  'tracker_live.auth_required',
  'discard requires authentication'
);

select is(
  pg_temp.error_hint($$select public.restart_live_tracker('00000000-0000-0000-0000-00000000e101')$$),
  'tracker_live.auth_required',
  'restart requires authentication'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000a03","role":"authenticated","user_role":"worker"}',
  true
);

-- ---------------------------------------------------------------------------
-- start
-- ---------------------------------------------------------------------------
select is(
  pg_temp.error_hint(format(
    $$select public.start_live_tracker('00000000-0000-0000-0000-000000000b01', %L)$$,
    repeat('x', 501)
  )),
  'tracker_live.description_too_long',
  'start rejects descriptions over 500 characters'
);

select is(
  (public.start_live_tracker('00000000-0000-0000-0000-000000000b01', 'RPC work')).live_status,
  'start'::public.tracker_live_status,
  'start_live_tracker creates a running timer'
);

reset role;
select set_config('request.jwt.claims', '{}', true);

insert into live_ids (kind, id)
select 'main', t.id
from public.trackers t
where t.user_id = '00000000-0000-0000-0000-000000000a03'
  and t.is_live
  and t.live_status = 'start'
order by t.created_at desc
limit 1;

select is(
  (select description from public.trackers where id = (select id from live_ids where kind = 'main')),
  'RPC work',
  'start stores the provided description'
);

-- backdate start_live_date so banked minutes are deterministic
update public.trackers
set start_live_date = pg_catalog.now() - interval '90 seconds'
where id = (select id from live_ids where kind = 'main');

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000a03","role":"authenticated","user_role":"worker"}',
  true
);

select is(
  pg_temp.error_hint($$select public.start_live_tracker('00000000-0000-0000-0000-000000000b01', 'second')$$),
  'tracker_live.already_active',
  'second start fails while a timer is running'
);

-- ---------------------------------------------------------------------------
-- pause / resume
-- ---------------------------------------------------------------------------
select is(
  (public.pause_live_tracker((select id from live_ids where kind = 'main'))).live_status,
  'pause'::public.tracker_live_status,
  'pause_live_tracker pauses a running timer'
);

select is(
  (select live_duration_minutes from public.trackers where id = (select id from live_ids where kind = 'main')),
  1,
  'pause banks floor(elapsed seconds / 60) minutes'
);

select is(
  (select start_live_date from public.trackers where id = (select id from live_ids where kind = 'main')),
  null,
  'pause clears start_live_date'
);

select is(
  pg_temp.error_hint(format(
    $$select public.pause_live_tracker(%L::uuid)$$,
    (select id from live_ids where kind = 'main')
  )),
  'tracker_live.not_running',
  'pause fails when the timer is already paused'
);

select is(
  pg_temp.error_hint($$select public.start_live_tracker('00000000-0000-0000-0000-000000000b01', 'while paused')$$),
  'tracker_live.already_active',
  'start fails while a timer is paused'
);

select is(
  pg_temp.error_hint($$select public.pause_live_tracker('00000000-0000-0000-0000-00000000dead')$$),
  'tracker_live.not_active',
  'pause fails for an unknown timer'
);

select is(
  (public.resume_live_tracker((select id from live_ids where kind = 'main'))).live_status,
  'start'::public.tracker_live_status,
  'resume_live_tracker resumes a paused timer'
);

select ok(
  (select start_live_date is not null from public.trackers where id = (select id from live_ids where kind = 'main')),
  'resume sets a fresh start_live_date'
);

select is(
  pg_temp.error_hint(format(
    $$select public.resume_live_tracker(%L::uuid)$$,
    (select id from live_ids where kind = 'main')
  )),
  'tracker_live.not_paused',
  'resume fails when the timer is already running'
);

select is(
  pg_temp.error_hint($$select public.resume_live_tracker('00000000-0000-0000-0000-00000000dead')$$),
  'tracker_live.not_active',
  'resume fails for an unknown timer'
);

-- ---------------------------------------------------------------------------
-- finish
-- ---------------------------------------------------------------------------
select is(
  pg_temp.error_hint(format(
    $$select public.finish_live_tracker(
      %L::uuid,
      '00000000-0000-0000-0000-000000000b01',
      current_date,
      'x',
      null
    )$$,
    (select id from live_ids where kind = 'main')
  )),
  'tracker_live.invalid_duration',
  'finish rejects a null duration'
);

select is(
  pg_temp.error_hint(format(
    $$select public.finish_live_tracker(
      %L::uuid,
      '00000000-0000-0000-0000-000000000b01',
      current_date,
      'x',
      0
    )$$,
    (select id from live_ids where kind = 'main')
  )),
  'tracker_live.invalid_duration',
  'finish rejects a non-positive duration'
);

select is(
  pg_temp.error_hint(format(
    $$select public.finish_live_tracker(
      %L::uuid,
      '00000000-0000-0000-0000-000000000b01',
      current_date,
      'x',
      1441
    )$$,
    (select id from live_ids where kind = 'main')
  )),
  'tracker_live.invalid_duration',
  'finish rejects a duration over 1440 minutes'
);

select is(
  pg_temp.error_hint(format(
    $$select public.finish_live_tracker(
      %L::uuid,
      '00000000-0000-0000-0000-000000000b01',
      current_date,
      %L,
      25
    )$$,
    (select id from live_ids where kind = 'main'),
    repeat('x', 501)
  )),
  'tracker_live.description_too_long',
  'finish rejects descriptions over 500 characters'
);

select is(
  pg_temp.error_hint(format(
    $$select public.finish_live_tracker(
      %L::uuid,
      '00000000-0000-0000-0000-000000000b01',
      current_date,
      'full day',
      1440
    )$$,
    (select id from live_ids where kind = 'main')
  )),
  'tracker_live.duration_exceeds_elapsed',
  'finish rejects billing a full day for a short timer'
);

-- bank 40 minutes so a shorter confirmed duration is still inside the elapsed total
reset role;
select set_config('request.jwt.claims', '{}', true);

update public.trackers
set
  live_duration_minutes = 40,
  start_live_date = pg_catalog.now()
where id = (select id from live_ids where kind = 'main');

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000a03","role":"authenticated","user_role":"worker"}',
  true
);

select is(
  pg_temp.error_hint(format(
    $$select public.finish_live_tracker(
      %L::uuid,
      '00000000-0000-0000-0000-000000000b01',
      current_date,
      'over',
      %s
    )$$,
    (select id from live_ids where kind = 'main'),
    (
      select private.live_banked_minutes(t, pg_catalog.now(), 'round') + 1
      from public.trackers t
      where t.id = (select id from live_ids where kind = 'main')
    )
  )),
  'tracker_live.duration_exceeds_elapsed',
  'finish rejects a duration one minute over the elapsed timer'
);

select is(
  (public.finish_live_tracker(
    (select id from live_ids where kind = 'main'),
    '00000000-0000-0000-0000-000000000b01',
    current_date,
    '  done  ',
    25
  )).duration_minutes,
  25,
  'finish_live_tracker saves a confirmed duration within the elapsed time'
);

select is(
  (select live_status from public.trackers where id = (select id from live_ids where kind = 'main')),
  'finish'::public.tracker_live_status,
  'finished timer is no longer active'
);

select is(
  (select description from public.trackers where id = (select id from live_ids where kind = 'main')),
  'done',
  'finish trims the description'
);

select is(
  (select start_live_date from public.trackers where id = (select id from live_ids where kind = 'main')),
  null,
  'finish clears start_live_date'
);

select is(
  pg_temp.error_hint(format(
    $$select public.finish_live_tracker(
      %L::uuid,
      '00000000-0000-0000-0000-000000000b01',
      current_date,
      'again',
      10
    )$$,
    (select id from live_ids where kind = 'main')
  )),
  'tracker_live.not_active',
  'finish fails on an already finished timer'
);

select is(
  pg_temp.error_hint(format(
    $$select public.pause_live_tracker(%L::uuid)$$,
    (select id from live_ids where kind = 'main')
  )),
  'tracker_live.not_active',
  'pause fails on a finished timer'
);

-- finish from paused state
select lives_ok(
  $$select public.start_live_tracker('00000000-0000-0000-0000-000000000b01', 'pause-then-finish')$$,
  'can start again after finish'
);

reset role;
select set_config('request.jwt.claims', '{}', true);

insert into live_ids (kind, id)
select 'paused_finish', t.id
from public.trackers t
where t.user_id = '00000000-0000-0000-0000-000000000a03'
  and t.is_live
  and t.live_status = 'start'
order by t.created_at desc
limit 1;

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000a03","role":"authenticated","user_role":"worker"}',
  true
);

select lives_ok(
  format($$select public.pause_live_tracker(%L::uuid)$$, (select id from live_ids where kind = 'paused_finish')),
  'pause before finish'
);

select is(
  (public.finish_live_tracker(
    (select id from live_ids where kind = 'paused_finish'),
    '00000000-0000-0000-0000-000000000b02',
    current_date - 1,
    null,
    1
  )).project_id,
  '00000000-0000-0000-0000-000000000b02'::uuid,
  'finish from paused updates project and date fields'
);

-- ---------------------------------------------------------------------------
-- discard brand-new (duration_minutes = 0 → delete)
-- ---------------------------------------------------------------------------
select lives_ok(
  $$select public.start_live_tracker('00000000-0000-0000-0000-000000000b01', '   ')$$,
  'start with blank description'
);

reset role;
select set_config('request.jwt.claims', '{}', true);

insert into live_ids (kind, id)
select 'discard_new', t.id
from public.trackers t
where t.user_id = '00000000-0000-0000-0000-000000000a03'
  and t.is_live
  and t.live_status in ('start', 'pause')
order by t.created_at desc
limit 1;

select is(
  (select description from public.trackers where id = (select id from live_ids where kind = 'discard_new')),
  null,
  'start stores blank/whitespace description as null'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000a03","role":"authenticated","user_role":"worker"}',
  true
);

select lives_ok(
  format(
    $$select public.discard_live_tracker(%L::uuid)$$,
    (select id from live_ids where kind = 'discard_new')
  ),
  'discard_live_tracker deletes a brand-new timer'
);

select is(
  (select count(*)::int from public.trackers where id = (select id from live_ids where kind = 'discard_new')),
  0,
  'discarded brand-new timer is gone'
);

select is(
  pg_temp.error_hint($$select public.discard_live_tracker('00000000-0000-0000-0000-00000000dead')$$),
  'tracker_live.not_active',
  'discard fails for an unknown timer'
);

-- ---------------------------------------------------------------------------
-- discard continued entry (duration_minutes > 0 → restore finish)
-- ---------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims', '{}', true);

insert into public.trackers (id, date, duration_minutes, project_id, user_id, is_live, live_status, live_duration_minutes)
values (
  '00000000-0000-0000-0000-00000000e101',
  current_date,
  40,
  '00000000-0000-0000-0000-000000000b01',
  '00000000-0000-0000-0000-000000000a03',
  false,
  'finish',
  40
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000a03","role":"authenticated","user_role":"worker"}',
  true
);

select is(
  (public.restart_live_tracker('00000000-0000-0000-0000-00000000e101')).live_status,
  'start'::public.tracker_live_status,
  'restart_live_tracker continues a saved entry'
);

select is(
  (select live_duration_minutes from public.trackers where id = '00000000-0000-0000-0000-00000000e101'),
  40,
  'restart banks the saved duration as live minutes'
);

select is(
  (public.discard_live_tracker('00000000-0000-0000-0000-00000000e101')).live_status,
  'finish'::public.tracker_live_status,
  'discard restores a continued entry instead of deleting it'
);

select is(
  (select duration_minutes from public.trackers where id = '00000000-0000-0000-0000-00000000e101'),
  40,
  'discard keeps the previously saved duration'
);

select is(
  (select live_duration_minutes from public.trackers where id = '00000000-0000-0000-0000-00000000e101'),
  40,
  'discard sets live_duration_minutes back to the saved duration'
);

select is(
  (select count(*)::int from public.trackers where id = '00000000-0000-0000-0000-00000000e101'),
  1,
  'continued entry still exists after discard'
);

-- ---------------------------------------------------------------------------
-- restart blocked by active timer / ownership
-- ---------------------------------------------------------------------------
select lives_ok(
  $$select public.start_live_tracker('00000000-0000-0000-0000-000000000b01', 'blocking')$$,
  'start a blocking timer before restart'
);

select is(
  pg_temp.error_hint($$select public.restart_live_tracker('00000000-0000-0000-0000-00000000e101')$$),
  'tracker_live.already_active',
  'restart fails while another timer is active'
);

select lives_ok(
  $$select public.discard_live_tracker(
    (select id from public.trackers
     where user_id = '00000000-0000-0000-0000-000000000a03'
       and is_live and live_status in ('start', 'pause')
     order by created_at desc limit 1)
  )$$,
  'discard the blocking timer'
);

select is(
  pg_temp.error_hint($$select public.restart_live_tracker('00000000-0000-0000-0000-00000000dead')$$),
  'tracker_live.not_active',
  'restart fails for an unknown timer'
);

-- another user's finished entry is invisible / not owned
reset role;
select set_config('request.jwt.claims', '{}', true);

insert into public.trackers (id, date, duration_minutes, project_id, user_id, is_live, live_status, live_duration_minutes)
values (
  '00000000-0000-0000-0000-00000000e102',
  current_date,
  30,
  '00000000-0000-0000-0000-000000000b01',
  '00000000-0000-0000-0000-000000000a02',
  false,
  'finish',
  30
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000a03","role":"authenticated","user_role":"worker"}',
  true
);

select is(
  pg_temp.error_hint($$select public.restart_live_tracker('00000000-0000-0000-0000-00000000e102')$$),
  'tracker_live.not_active',
  'restart fails for another user''s timer'
);

select is(
  pg_temp.error_hint($$select public.discard_live_tracker('00000000-0000-0000-0000-00000000e102')$$),
  'tracker_live.not_active',
  'discard fails for another user''s timer'
);

-- ---------------------------------------------------------------------------
-- restart refuses a running or paused timer so banked elapsed time stays put
-- ---------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims', '{}', true);

insert into public.trackers (
  id,
  date,
  duration_minutes,
  project_id,
  user_id,
  is_live,
  live_status,
  live_duration_minutes,
  start_live_date
)
values (
  '00000000-0000-0000-0000-00000000e103',
  current_date,
  5,
  '00000000-0000-0000-0000-000000000b01',
  '00000000-0000-0000-0000-000000000a03',
  true,
  'start',
  17,
  timestamptz '2026-12-02 10:00:00+00'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000a03","role":"authenticated","user_role":"worker"}',
  true
);

select is(
  pg_temp.error_hint($$select public.restart_live_tracker('00000000-0000-0000-0000-00000000e103')$$),
  'tracker_live.not_finished',
  'restart fails for a running timer'
);

select is(
  (select live_duration_minutes from public.trackers where id = '00000000-0000-0000-0000-00000000e103'),
  17,
  'restart keeps banked minutes on a running timer'
);

select is(
  (select start_live_date from public.trackers where id = '00000000-0000-0000-0000-00000000e103'),
  timestamptz '2026-12-02 10:00:00+00',
  'restart keeps start_live_date on a running timer'
);

reset role;
select set_config('request.jwt.claims', '{}', true);

update public.trackers
set
  live_status = 'pause',
  live_duration_minutes = 22,
  start_live_date = null,
  duration_minutes = 5
where id = '00000000-0000-0000-0000-00000000e103';

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000a03","role":"authenticated","user_role":"worker"}',
  true
);

select is(
  pg_temp.error_hint($$select public.restart_live_tracker('00000000-0000-0000-0000-00000000e103')$$),
  'tracker_live.not_finished',
  'restart fails for a paused timer'
);

select is(
  (select live_duration_minutes from public.trackers where id = '00000000-0000-0000-0000-00000000e103'),
  22,
  'restart keeps banked minutes on a paused timer'
);

select is(
  (select start_live_date from public.trackers where id = '00000000-0000-0000-0000-00000000e103'),
  null,
  'restart leaves a paused timer without a start time'
);

-- a saved entry that was never live has a null status and must still continue
reset role;
select set_config('request.jwt.claims', '{}', true);

update public.trackers
set
  is_live = false,
  live_status = 'finish',
  start_live_date = null
where id = '00000000-0000-0000-0000-00000000e103';

insert into public.trackers (
  id,
  date,
  duration_minutes,
  project_id,
  user_id,
  is_live,
  live_duration_minutes
)
values (
  '00000000-0000-0000-0000-00000000e104',
  current_date,
  15,
  '00000000-0000-0000-0000-000000000b01',
  '00000000-0000-0000-0000-000000000a03',
  false,
  0
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000a03","role":"authenticated","user_role":"worker"}',
  true
);

select is(
  (public.restart_live_tracker('00000000-0000-0000-0000-00000000e104')).live_status,
  'start'::public.tracker_live_status,
  'restart continues a saved entry that was never live'
);

select is(
  (select live_duration_minutes from public.trackers where id = '00000000-0000-0000-0000-00000000e104'),
  15,
  'restart banks the saved duration for a manual entry'
);

-- ---------------------------------------------------------------------------
-- direct postgrest writes cannot skip the rpc row locks
-- ---------------------------------------------------------------------------
select is(
  pg_temp.error_hint(
    $$insert into public.trackers (date, duration_minutes, project_id, is_live, live_status, start_live_date)
      values (current_date, 0, '00000000-0000-0000-0000-000000000b01', true, 'start', now())$$
  ),
  'tracker_live.direct_write',
  'a direct insert cannot start a live timer'
);

select is(
  (public.pause_live_tracker('00000000-0000-0000-0000-00000000e104')).live_status,
  'pause'::public.tracker_live_status,
  'pause still writes live columns through the rpc'
);

select is(
  pg_temp.error_hint(
    $$update public.trackers
      set live_status = 'start', start_live_date = now(), live_duration_minutes = 0
      where id = '00000000-0000-0000-0000-00000000e104'$$
  ),
  'tracker_live.direct_write',
  'a direct update cannot overwrite a paused timer'
);

select is(
  (select live_status from public.trackers where id = '00000000-0000-0000-0000-00000000e104'),
  'pause'::public.tracker_live_status,
  'a rejected live update leaves the timer paused'
);

select is(
  (select start_live_date from public.trackers where id = '00000000-0000-0000-0000-00000000e104'),
  null,
  'a rejected live update does not restart the clock'
);

select lives_ok(
  $$update public.trackers set description = 'note' where id = '00000000-0000-0000-0000-00000000e104'$$,
  'a direct update can still change non-live columns'
);

select lives_ok(
  $$update public.trackers
    set description = 'note again',
        is_live = is_live,
        live_status = live_status,
        live_duration_minutes = live_duration_minutes,
        start_live_date = start_live_date
    where id = '00000000-0000-0000-0000-00000000e104'$$,
  'writing the current live columns back is not a transition'
);

select is(
  pg_temp.error_hint($$delete from public.trackers where id = '00000000-0000-0000-0000-00000000e104'$$),
  'tracker_live.direct_write',
  'a direct delete cannot discard an active timer'
);

select is(
  (select count(*)::int from public.trackers where id = '00000000-0000-0000-0000-00000000e104'),
  1,
  'the active timer is still there'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000a02","role":"authenticated","user_role":"manager"}',
  true
);

select is(
  pg_temp.error_hint(
    $$update public.trackers
      set live_status = 'start', start_live_date = now()
      where id = '00000000-0000-0000-0000-00000000e104'$$
  ),
  'tracker_live.direct_write',
  'a manager cannot change live columns directly either'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000a03","role":"authenticated","user_role":"worker"}',
  true
);

select lives_ok(
  $$insert into public.trackers (
      date, duration_minutes, project_id, is_live, live_status, live_duration_minutes, start_live_date
    ) values (
      current_date, 10, '00000000-0000-0000-0000-000000000b01', false, null, 0, null
    )$$,
  'a time entry can set live columns to their empty defaults'
);

select lives_ok(
  $$select public.finish_live_tracker(
    '00000000-0000-0000-0000-00000000e104',
    '00000000-0000-0000-0000-000000000b01',
    current_date,
    'saved',
    15
  )$$,
  'finish still writes live columns through the rpc'
);

select lives_ok(
  $$delete from public.trackers where id = '00000000-0000-0000-0000-00000000e104'$$,
  'a finished timer can be deleted directly'
);

select * from finish();

rollback;
