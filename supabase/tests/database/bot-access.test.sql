begin;

select plan(58);

-- seeded users: a01 admin, a02 manager, a03 worker
-- bots used here: b0a1 reads as the admin, b0a2 as the manager, b0a3 as the worker

create schema bot_test;
grant usage on schema bot_test to authenticated;

-- puts a user's token on the session
create function bot_test.act_as(user_id uuid, user_role text)
returns void
language sql
as $fn$
  select pg_catalog.set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', user_id, 'role', 'authenticated', 'user_role', user_role)::text,
    true
  );
$fn$;

-- everything the caller can read: every public table (so new tables are compared too),
-- plus the two read rpcs. bot_accounts is left out: it is not delegated.
create function bot_test.snapshot()
returns jsonb
language plpgsql
as $fn$
declare
  result jsonb := '{}';
  relation text;
  visible jsonb;
begin
  for relation in
    select tablename from pg_catalog.pg_tables
    where schemaname = 'public' and tablename <> 'bot_accounts'
    order by tablename
  loop
    execute format('select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), ''[]'') from public.%I t', relation)
    into visible;
    result := result || jsonb_build_object(relation, visible);
  end loop;

  select coalesce(jsonb_agg(to_jsonb(p) order by p.id), '[]') into visible from public.get_project_people() p;
  result := result || jsonb_build_object('rpc_project_people', visible);

  select coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text), '[]') into visible
  from public.get_report_time(date '2000-01-01', date '2100-01-01') r;

  return result || jsonb_build_object('rpc_report_time', visible);
end;
$fn$;

-- tries to update and to delete every public table as the caller, undoes each attempt, and
-- lists the ones that reached a row
create function bot_test.changeable_tables()
returns setof text
language plpgsql
as $fn$
declare
  relation text;
  set_column name;
  statements text[];
  statement text;
  affected bigint;
begin
  for relation in select tablename from pg_catalog.pg_tables where schemaname = 'public' order by tablename loop
    select a.attname into set_column
    from pg_catalog.pg_attribute a
    where a.attrelid = format('public.%I', relation)::regclass
      and a.attnum > 0
      and not a.attisdropped
      and has_column_privilege(a.attrelid, a.attnum, 'UPDATE')
    order by a.attnum
    limit 1;

    statements := array[format('delete from public.%I', relation)];

    if set_column is not null then
      statements := statements || format('update public.%I set %I = %I', relation, set_column, set_column);
    end if;

    foreach statement in array statements loop
      affected := 0;

      begin
        execute statement;
        get diagnostics affected = row_count;
        raise exception 'undo';
      exception
        when raise_exception then
          if affected > 0 then
            return next statement;
          end if;
        when insufficient_privilege then
          null;
        -- any other error means the statement got as far as a row
        when others then
          return next statement || ' -> ' || sqlerrm;
      end;
    end loop;
  end loop;
end;
$fn$;

-- runs the data api hook and reports whether it made the transaction read only, then
-- undoes it so the rest of the test can still write
create function bot_test.read_only_after_pre_request()
returns text
language plpgsql
as $fn$
declare
  result text;
begin
  begin
    perform private.pre_request();
    result := current_setting('transaction_read_only');
    raise exception 'undo';
  exception
    when raise_exception then
      null;
  end;

  return result;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- fixtures
-- ---------------------------------------------------------------------------

-- a project run by the manager with the worker on it, so every role has something to read
insert into public.projects (id, name, client, type, manager_id)
values ('00000000-0000-0000-0000-00000000b0d1', 'Bot Test Project', 'Test Corp', 'time_material', '00000000-0000-0000-0000-000000000a02');

insert into public.project_members (project_id, user_id)
values ('00000000-0000-0000-0000-00000000b0d1', '00000000-0000-0000-0000-000000000a03');

insert into public.trackers (project_id, user_id, date, duration_minutes)
values ('00000000-0000-0000-0000-00000000b0d1', '00000000-0000-0000-0000-000000000a03', current_date, 60);

insert into public.leave_requests (user_id, leave_type, start_date, end_date)
values ('00000000-0000-0000-0000-000000000a03', 'vacation', date '2031-03-03', date '2031-03-04');

-- the order the server uses: the bot row first, then the auth user
insert into public.bot_accounts (bot_id, owner_id, login_email)
values
  ('00000000-0000-0000-0000-00000000b0a1', '00000000-0000-0000-0000-000000000a01', 'bot-a1@bots.test'),
  ('00000000-0000-0000-0000-00000000b0a2', '00000000-0000-0000-0000-000000000a02', 'bot-a2@bots.test'),
  ('00000000-0000-0000-0000-00000000b0a3', '00000000-0000-0000-0000-000000000a03', 'bot-a3@bots.test');

insert into auth.users (id, email)
values
  ('00000000-0000-0000-0000-00000000b0a1', 'bot-a1@bots.test'),
  ('00000000-0000-0000-0000-00000000b0a2', 'bot-a2@bots.test'),
  ('00000000-0000-0000-0000-00000000b0a3', 'bot-a3@bots.test');

-- ---------------------------------------------------------------------------
-- identity and token
-- ---------------------------------------------------------------------------

select is_empty(
  $$ select id from public.users where id::text like '%-00000000b0a_' $$,
  'a bot gets no profile row'
);

select is_empty(
  $$ select user_id from public.user_access where user_id::text like '%-00000000b0a_' $$,
  'a bot gets no access row'
);

select throws_ok(
  $$ insert into public.bot_accounts (bot_id, owner_id, login_email)
     values (gen_random_uuid(), '00000000-0000-0000-0000-000000000a03', 'second@bots.test') $$,
  '23505',
  null,
  'a person has one active bot at a time'
);

select is(
  private.custom_access_token_hook(jsonb_build_object('user_id', '00000000-0000-0000-0000-00000000b0a1', 'claims', '{}'::jsonb, 'authentication_method', 'password'))
    -> 'claims',
  '{"user_role": "admin", "bot_owner_id": "00000000-0000-0000-0000-000000000a01"}'::jsonb,
  'a bot token carries the owner''s role and id'
);

select is(
  private.custom_access_token_hook(jsonb_build_object('user_id', '00000000-0000-0000-0000-00000000b0a1', 'claims', '{}'::jsonb, 'authentication_method', 'token_refresh'))
    -> 'claims' -> 'user_role',
  '"admin"'::jsonb,
  'a bot''s session can be refreshed'
);

-- what the auth server names the sign-ins that need only the mailbox, or another provider
select is_empty(
  $$ select method
     from unnest(array['recovery', 'magiclink', 'otp', 'invite', 'email/signup', 'email_change', 'oauth', null]) as method
     where private.custom_access_token_hook(jsonb_build_object('user_id', '00000000-0000-0000-0000-00000000b0a1', 'claims', '{}'::jsonb, 'authentication_method', method))
       -> 'error' ->> 'http_code' is distinct from '403' $$,
  'a bot gets no token for any sign-in but by password'
);

select is(
  private.custom_access_token_hook(jsonb_build_object('user_id', '00000000-0000-0000-0000-000000000a03', 'claims', '{}'::jsonb, 'authentication_method', 'recovery'))
    -> 'claims',
  '{"user_role": "worker"}'::jsonb,
  'a person still signs in from a reset link'
);

select is(
  private.custom_access_token_hook(jsonb_build_object('user_id', '00000000-0000-0000-0000-000000000a03', 'claims', '{}'::jsonb))
    -> 'claims',
  '{"user_role": "worker"}'::jsonb,
  'a person''s token is unchanged'
);

select ok(
  (select 'pgrst.db_pre_request=private.pre_request' = any (rolconfig) from pg_catalog.pg_roles where rolname = 'authenticator'),
  'the data api runs the read only hook before every request'
);

-- ---------------------------------------------------------------------------
-- a bot reads exactly what its owner reads
-- ---------------------------------------------------------------------------

set local role authenticated;

select bot_test.act_as('00000000-0000-0000-0000-000000000a01', 'admin');
select set_config('bot_test.owner', bot_test.snapshot()::text, true);
select bot_test.act_as('00000000-0000-0000-0000-00000000b0a1', 'admin');
select is(bot_test.snapshot(), current_setting('bot_test.owner')::jsonb, 'an admin''s bot reads what the admin reads');

select bot_test.act_as('00000000-0000-0000-0000-000000000a02', 'manager');
select set_config('bot_test.owner', bot_test.snapshot()::text, true);
select bot_test.act_as('00000000-0000-0000-0000-00000000b0a2', 'manager');
select is(bot_test.snapshot(), current_setting('bot_test.owner')::jsonb, 'a manager''s bot reads what the manager reads');

select bot_test.act_as('00000000-0000-0000-0000-000000000a03', 'worker');
select set_config('bot_test.owner', bot_test.snapshot()::text, true);
select bot_test.act_as('00000000-0000-0000-0000-00000000b0a3', 'worker');
select is(bot_test.snapshot(), current_setting('bot_test.owner')::jsonb, 'a worker''s bot reads what the worker reads');

select ok(
  (select count(*) from public.trackers) > 0
    and (select count(*) from public.leave_requests) > 0
    and (select count(*) from public.projects where id = '00000000-0000-0000-0000-00000000b0d1') = 1,
  'the worker''s bot really sees the worker''s time, leave and projects'
);

select is_empty(
  $$ select bot_id from public.bot_accounts $$,
  'a bot cannot list bot accounts'
);

select bot_test.act_as('00000000-0000-0000-0000-000000000a03', 'worker');

select results_eq(
  $$ select bot_id from public.bot_accounts $$,
  $$ values ('00000000-0000-0000-0000-00000000b0a3'::uuid) $$,
  'a person sees only their own bot'
);

select throws_ok(
  $$ update public.bot_accounts set owner_id = '00000000-0000-0000-0000-000000000a01' $$,
  '42501',
  null,
  'a person cannot point their bot at someone else'
);

-- ---------------------------------------------------------------------------
-- assignment changes reach the bot at once
-- ---------------------------------------------------------------------------

reset role;
delete from public.project_members
where project_id = '00000000-0000-0000-0000-00000000b0d1' and user_id = '00000000-0000-0000-0000-000000000a03';
set local role authenticated;
select bot_test.act_as('00000000-0000-0000-0000-00000000b0a3', 'worker');

select is_empty(
  $$ select id from public.projects where id = '00000000-0000-0000-0000-00000000b0d1' $$,
  'the bot loses a project when the owner is removed from it'
);

reset role;
insert into public.project_members (project_id, user_id)
values ('00000000-0000-0000-0000-00000000b0d1', '00000000-0000-0000-0000-000000000a03');
set local role authenticated;

select isnt_empty(
  $$ select id from public.projects where id = '00000000-0000-0000-0000-00000000b0d1' $$,
  'the bot gains a project when the owner is added to it'
);

-- ---------------------------------------------------------------------------
-- every write is refused, with the owner's full role on the token
-- ---------------------------------------------------------------------------

select bot_test.act_as('00000000-0000-0000-0000-000000000a01', 'admin');

select isnt_empty(
  $$ select bot_test.changeable_tables() $$,
  'control: an admin can change rows, so the empty results below mean something'
);

select bot_test.act_as('00000000-0000-0000-0000-00000000b0a1', 'admin');

select is_empty($$ select bot_test.changeable_tables() $$, 'an admin''s bot cannot update or delete anything');

select throws_ok(
  $$ insert into public.projects (name, manager_id) values ('Bot made', '00000000-0000-0000-0000-000000000a02') $$,
  '42501',
  null,
  'an admin''s bot cannot create a project'
);

select throws_ok(
  $$ select public.create_project('Bot made', '00000000-0000-0000-0000-000000000a02') $$,
  '42501',
  null,
  'an admin''s bot cannot create a project through the rpc'
);

select throws_ok(
  $$ insert into public.project_members (project_id, user_id)
     values ('00000000-0000-0000-0000-00000000b0d1', '00000000-0000-0000-0000-000000000a01') $$,
  '42501',
  null,
  'an admin''s bot cannot add a project member'
);

select throws_ok(
  $$ insert into public.leave_allowances (user_id, year, leave_type, days)
     values ('00000000-0000-0000-0000-000000000a03', 2031, 'vacation', 20) $$,
  '42501',
  null,
  'an admin''s bot cannot set a leave allowance'
);

select throws_ok(
  $$ select public.create_invoice('00000000-0000-0000-0000-00000000b0d1', date '2001-01-01', date '2001-01-31') $$,
  '42501',
  'permission denied: this account cannot create invoices',
  'an admin''s bot cannot create an invoice'
);

select bot_test.act_as('00000000-0000-0000-0000-00000000b0a2', 'manager');
select is_empty($$ select bot_test.changeable_tables() $$, 'a manager''s bot cannot update or delete anything');

select bot_test.act_as('00000000-0000-0000-0000-00000000b0a3', 'worker');
select is_empty($$ select bot_test.changeable_tables() $$, 'a worker''s bot cannot update or delete anything');

select throws_ok(
  $$ insert into public.trackers (project_id, user_id, date, duration_minutes)
     values ('00000000-0000-0000-0000-00000000b0d1', '00000000-0000-0000-0000-000000000a03', current_date, 15) $$,
  '42501',
  null,
  'a bot cannot log time for its owner'
);

select throws_ok(
  $$ insert into public.leave_requests (user_id, leave_type, start_date, end_date)
     values ('00000000-0000-0000-0000-000000000a03', 'vacation', date '2031-04-07', date '2031-04-08') $$,
  '42501',
  null,
  'a bot cannot request leave for its owner'
);

select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('avatars', '00000000-0000-0000-0000-00000000b0a3/a.png') $$,
  '42501',
  null,
  'a bot cannot upload a file'
);

select is(bot_test.read_only_after_pre_request(), 'on', 'a bot''s data api request is read only');

select bot_test.act_as('00000000-0000-0000-0000-000000000a03', 'worker');
select is(bot_test.read_only_after_pre_request(), 'off', 'a person''s data api request is not');

-- ---------------------------------------------------------------------------
-- a blocked owner takes the bot with them
-- ---------------------------------------------------------------------------

reset role;
update public.user_access set is_blocked = true where user_id = '00000000-0000-0000-0000-000000000a03';

select is(
  private.custom_access_token_hook(jsonb_build_object('user_id', '00000000-0000-0000-0000-00000000b0a3', 'claims', '{}'::jsonb, 'authentication_method', 'password'))
    -> 'claims' -> 'user_role',
  'null'::jsonb,
  'the bot of a blocked owner gets no role'
);

set local role authenticated;
select bot_test.act_as('00000000-0000-0000-0000-00000000b0a3', 'worker');

select is_empty(
  $$ select key from jsonb_each(bot_test.snapshot()) where value <> '[]'::jsonb $$,
  'the bot of a blocked owner reads nothing'
);

reset role;
update public.user_access set is_blocked = false where user_id = '00000000-0000-0000-0000-000000000a03';
set local role authenticated;

select is_empty(
  $$ select key from jsonb_each(bot_test.snapshot()) where value <> '[]'::jsonb $$,
  'unblocking the owner does not bring the bot back'
);

reset role;

select isnt(
  (select revoked_at from public.bot_accounts where bot_id = '00000000-0000-0000-0000-00000000b0a3'),
  null,
  'blocking an owner revokes their bot'
);

select is_empty(
  $$ select id from auth.users where id = '00000000-0000-0000-0000-00000000b0a3' $$,
  'blocking an owner deletes their bot''s auth account, which frees its address'
);

-- restore the worker's bot for the sections below
update public.bot_accounts set revoked_at = null where bot_id = '00000000-0000-0000-0000-00000000b0a3';
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000b0a3', 'bot-a3@bots.test');

-- ---------------------------------------------------------------------------
-- an owner's password change revokes the bot and deletes its auth account
-- ---------------------------------------------------------------------------

reset role;
insert into auth.sessions (id, user_id)
values ('00000000-0000-0000-0000-00000000e0a3', '00000000-0000-0000-0000-00000000b0a3');
-- the auth server makes this change with no jwt on the session
select pg_catalog.set_config('request.jwt.claims', '', true);
update auth.users set encrypted_password = extensions.crypt('Changed123', extensions.gen_salt('bf'))
where id = '00000000-0000-0000-0000-000000000a03';

select isnt(
  (select revoked_at from public.bot_accounts where bot_id = '00000000-0000-0000-0000-00000000b0a3'),
  null,
  'an owner''s password change revokes their bot'
);

select is_empty(
  $$ select id from auth.users where id = '00000000-0000-0000-0000-00000000b0a3' $$,
  'an owner''s password change deletes their bot''s auth account'
);

select is_empty(
  $$ select id from auth.sessions where user_id = '00000000-0000-0000-0000-00000000b0a3' $$,
  'an owner''s password change ends their bot''s sessions'
);

select is(
  private.custom_access_token_hook(jsonb_build_object('user_id', '00000000-0000-0000-0000-00000000b0a3', 'claims', '{}'::jsonb, 'authentication_method', 'password'))
    -> 'claims' -> 'user_role',
  'null'::jsonb,
  'a bot revoked by a password change gets no role'
);

set local role authenticated;
select bot_test.act_as('00000000-0000-0000-0000-00000000b0a3', 'worker');

select is_empty(
  $$ select key from jsonb_each(bot_test.snapshot()) where value <> '[]'::jsonb $$,
  'a token issued before the owner''s password change reads nothing'
);

reset role;
select pg_catalog.set_config('request.jwt.claims', '', true);
-- a change with no active bot is harmless; the password checks below expect this password
update auth.users set encrypted_password = extensions.crypt('Changed456', extensions.gen_salt('bf'))
where id = '00000000-0000-0000-0000-000000000a03';

update auth.users set encrypted_password = extensions.crypt('Bot12345', extensions.gen_salt('bf'))
where id = '00000000-0000-0000-0000-00000000b0a1';

select ok(
  (select b.revoked_at is null from public.bot_accounts b where b.bot_id = '00000000-0000-0000-0000-00000000b0a1')
  and exists (select 1 from auth.users u where u.id = '00000000-0000-0000-0000-00000000b0a1'),
  'a bot''s own password change revokes nothing'
);

-- restore the worker's bot for the sections below
update public.bot_accounts set revoked_at = null where bot_id = '00000000-0000-0000-0000-00000000b0a3';
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000b0a3', 'bot-a3@bots.test');

-- ---------------------------------------------------------------------------
-- the server checks the current password before creating or resetting a bot
-- ---------------------------------------------------------------------------

select is(public.check_user_password('00000000-0000-0000-0000-000000000a03', 'Changed456'), 'valid', 'the current password is valid');
select is(public.check_user_password('00000000-0000-0000-0000-000000000a03', 'Changed123'), 'invalid', 'an old password is invalid');
select is(public.check_user_password(gen_random_uuid(), 'Changed456'), 'invalid', 'an unknown user has no valid password');

select public.check_user_password('00000000-0000-0000-0000-000000000a03', 'wrong') from generate_series(1, 4);

select is(
  public.check_user_password('00000000-0000-0000-0000-000000000a03', 'Changed456'),
  'throttled',
  'after 5 failures in 15 minutes even the right password is not checked'
);

update private.password_check_failures set window_started_at = now() - interval '16 minutes';

select is(public.check_user_password('00000000-0000-0000-0000-000000000a03', 'Changed456'), 'valid', 'the limit lifts after 15 minutes');

set local role authenticated;
select bot_test.act_as('00000000-0000-0000-0000-000000000a03', 'worker');

select throws_ok(
  $$ select public.check_user_password('00000000-0000-0000-0000-000000000a03', 'Changed456') $$,
  '42501',
  null,
  'only the server may check a password'
);

-- ---------------------------------------------------------------------------
-- revoked and ownerless bots never act as anyone
-- ---------------------------------------------------------------------------

reset role;
update public.bot_accounts set revoked_at = now() where bot_id = '00000000-0000-0000-0000-00000000b0a1';

select is(
  private.custom_access_token_hook(jsonb_build_object('user_id', '00000000-0000-0000-0000-00000000b0a1', 'claims', '{}'::jsonb, 'authentication_method', 'password'))
    -> 'claims' -> 'user_role',
  'null'::jsonb,
  'a revoked bot gets no role'
);

set local role authenticated;
-- the token it already holds still says admin
select bot_test.act_as('00000000-0000-0000-0000-00000000b0a1', 'admin');

select is_empty(
  $$ select key from jsonb_each(bot_test.snapshot()) where value <> '[]'::jsonb $$,
  'a revoked bot reads nothing, even with an admin token'
);

select throws_ok(
  $$ insert into public.leave_allowances (user_id, year, leave_type, days)
     values ('00000000-0000-0000-0000-000000000a03', 2032, 'vacation', 20) $$,
  '42501',
  null,
  'a revoked bot cannot write'
);

reset role;

select lives_ok(
  $$ insert into public.bot_accounts (bot_id, owner_id, login_email)
     values (gen_random_uuid(), '00000000-0000-0000-0000-000000000a01', 'bot-a1@bots.test') $$,
  'a new bot can take the address of a revoked one'
);

select throws_ok(
  $$ insert into public.bot_accounts (bot_id, login_email) values (gen_random_uuid(), 'bot-a3@bots.test') $$,
  '23505',
  null,
  'two active bots cannot share an address'
);

update public.bot_accounts set owner_id = null where bot_id = '00000000-0000-0000-0000-00000000b0a2';
set local role authenticated;
select bot_test.act_as('00000000-0000-0000-0000-00000000b0a2', 'manager');

select is_empty(
  $$ select key from jsonb_each(bot_test.snapshot()) where value <> '[]'::jsonb $$,
  'a bot whose owner was deleted reads nothing'
);

-- ---------------------------------------------------------------------------
-- an owner's email change revokes the bot: its address may sit under the old mailbox
-- ---------------------------------------------------------------------------

reset role;
-- the auth server makes this change with no jwt on the session
select pg_catalog.set_config('request.jwt.claims', '', true);
update auth.users set email = 'worker-moved@bots.test' where id = '00000000-0000-0000-0000-000000000a03';

select isnt(
  (select revoked_at from public.bot_accounts where bot_id = '00000000-0000-0000-0000-00000000b0a3'),
  null,
  'an owner''s email change revokes their bot'
);

set local role authenticated;
select bot_test.act_as('00000000-0000-0000-0000-00000000b0a3', 'worker');

select is_empty(
  $$ select key from jsonb_each(bot_test.snapshot()) where value <> '[]'::jsonb $$,
  'the bot of an owner who changed email reads nothing'
);

-- ---------------------------------------------------------------------------
-- create_invoice applies the session gate to people too
-- ---------------------------------------------------------------------------

reset role;
update public.user_access set is_blocked = true where user_id = '00000000-0000-0000-0000-000000000a01';
set local role authenticated;
select bot_test.act_as('00000000-0000-0000-0000-000000000a01', 'admin');

select throws_ok(
  $$ select public.create_invoice('00000000-0000-0000-0000-00000000b0d1', date '2001-01-01', date '2001-01-31') $$,
  '42501',
  'permission denied: this account cannot create invoices',
  'a blocked admin with a live token cannot create an invoice'
);

select * from finish();

rollback;
