-- migration: read-only bot accounts
-- purpose: let a person have one read-only bot that sees exactly what they see. the bot is
--   its own supabase auth account that owns no data: reads are evaluated as its owner and
--   every write is refused. nothing is copied, so role, assignment and block changes reach
--   the bot by construction. a password change by the owner (by any path, recovery
--   included) and blocking the owner both revoke the bot and delete its auth account, which
--   ends its sessions; the owner then creates a new bot. the revoked row is kept, so a token
--   issued to the deleted bot is refused until it expires. a bot signs in with its password
--   only, because its address can be any mailbox.
-- affected objects: table public.bot_accounts (new); table private.password_check_failures
--   (new); functions private.is_bot(), private.effective_user_id(), private.pre_request(),
--   private.revoke_owner_bots(uuid), private.handle_owner_password_change(),
--   private.handle_owner_blocked(),
--   public.check_user_password(uuid, text) (new); triggers on_auth_user_password_changed on
--   auth.users and on_user_access_blocked on public.user_access (new); private.is_not_blocked(),
--   private.custom_access_token_hook(jsonb), public.handle_new_user(),
--   public.handle_auth_user_email_change(),
--   private.accessible_project_ids(), private.responsible_project_ids(),
--   private.managed_project_ids(), private.is_project_manager(uuid),
--   private.is_project_member(uuid), public.get_project_people() (replaced); select
--   policies on public.users, user_access, projects, project_rates, trackers,
--   leave_requests, leave_allowances and storage.objects (avatars); new restrictive write
--   policies on every public table and storage.objects; role setting
--   pgrst.db_pre_request on authenticator.
-- special risks:
--   - changes the rls model: own-row checks in select policies now compare with
--     private.effective_user_id() instead of auth.uid(). for anyone who is not a bot the
--     two are the same value.
--   - private.pre_request() runs before every data api request. if it fails, every request
--     fails. the setting replaces any other pgrst.db_pre_request.
--   - the trigger on auth.users runs inside every password change the auth server makes
--     and deletes rows from auth.users: only bot accounts of that person that have no
--     profile. if it fails, the password change fails. an auth server that rehashes a
--     stored password (a hash cost or algorithm upgrade) also revokes the bot; the owner
--     creates a new one.
--   - the trigger on user_access runs inside every block and deletes the same rows. if it
--     fails, blocking fails.
--   - check_user_password reads auth.users.encrypted_password. only service_role may call it.
--   - the token hook is what keeps the holder of a bot's mailbox out: with the hook turned
--     off, a reset or sign-in link would open a bot session.

-- ---------------------------------------------------------------------------
-- bot_accounts
-- ---------------------------------------------------------------------------

create table public.bot_accounts (
  -- auth.users.id. no foreign key on purpose: the row is written before the auth user
  -- exists (so the signup trigger knows it is a bot) and is kept after that user is
  -- deleted, so a token issued to a revoked bot can never pass as an ordinary user
  bot_id uuid primary key,
  owner_id uuid references public.users (id) on delete set null,
  login_email text not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  constraint bot_accounts_not_own_owner check (bot_id <> owner_id)
);

comment on table public.bot_accounts is
  'read-only bot accounts and whom each one reads as; rows are revoked, never deleted';

create index bot_accounts_owner_id_idx on public.bot_accounts (owner_id);
create unique index bot_accounts_one_active_per_owner_idx on public.bot_accounts (owner_id)
  where revoked_at is null;

-- unique among active bots only: the default address is always <owner>+bot@<domain>,
-- so the next bot after a revoke reuses it. auth.users still refuses two accounts with one
-- email
create unique index bot_accounts_active_login_email_idx on public.bot_accounts (login_email)
  where revoked_at is null;

alter table public.bot_accounts enable row level security;

-- scoped to api roles: supabase_auth_admin reads this table from the signup trigger and
-- the token hook without a jwt
create policy "require secure session"
  on public.bot_accounts
  as restrictive
  for all
  to anon, authenticated
  using ((select private.is_secure()))
  with check ((select private.is_secure()));

-- the owner sees their own bot. a bot never matches (it owns nothing)
create policy "bot_accounts_select_own"
  on public.bot_accounts
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

create policy "bot_accounts_select_auth_admin"
  on public.bot_accounts
  for select
  to supabase_auth_admin
  using (true);

-- no insert, update or delete policies: only the server (service role) creates and revokes
-- safety: revokes only remove supabase default privileges on this brand-new table
revoke all on table public.bot_accounts from anon, authenticated;
grant select on table public.bot_accounts to authenticated;
grant select on table public.bot_accounts to supabase_auth_admin;
grant all on table public.bot_accounts to service_role;

-- ---------------------------------------------------------------------------
-- who is calling
-- ---------------------------------------------------------------------------

-- security definer justification: both run inside policies for callers that cannot read
-- this row (a bot cannot read bot_accounts), and reading the table as the caller from
-- inside private.is_secure() would recurse. each exposes only a fact about the caller.
create or replace function private.is_bot()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.bot_accounts b
    where b.bot_id = (select auth.uid())
  );
$$;

comment on function private.is_bot() is 'true when the caller is a bot account, revoked or not';

-- whose data the caller reads: the owner for a bot, null for a revoked bot,
-- otherwise the caller themselves
create or replace function private.effective_user_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when b.bot_id is null then caller.id
    when b.revoked_at is null then b.owner_id
  end
  from (select auth.uid() as id) as caller
  left join public.bot_accounts b on b.bot_id = caller.id;
$$;

comment on function private.effective_user_id() is
  'user whose rows the caller may read as their own: the owner for a bot, else auth.uid()';

grant execute on function private.is_bot() to anon, authenticated, service_role;
grant execute on function private.effective_user_id() to anon, authenticated, service_role;

-- private.is_secure() calls this, so it is what cuts off a bot on its next request
create or replace function private.is_not_blocked()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1
    from public.user_access ua
    where ua.user_id = (select private.effective_user_id())
      and ua.is_blocked
  )
  and not exists (
    select 1
    from public.bot_accounts b
    where b.bot_id = (select auth.uid())
      and (b.revoked_at is not null or b.owner_id is null)
  );
$$;

comment on function private.is_not_blocked() is
  'false for a blocked user, a bot of a blocked user and a revoked bot; true for anon and service sessions';

-- ---------------------------------------------------------------------------
-- auth: token hook and signup trigger
-- ---------------------------------------------------------------------------

-- same hook as 20261113110305, plus: a bot carries its owner's role and a bot_owner_id
-- claim, which the app uses to know whose data to show. a revoked bot gets no role
create or replace function private.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  claims jsonb;
  role_source_id uuid := (event ->> 'user_id')::uuid;
  owner uuid;
  is_cut_off boolean;
  user_role public.user_role;
  is_blocked boolean;
begin
  claims := event -> 'claims';

  select b.owner_id, b.revoked_at is not null
  into owner, is_cut_off
  from public.bot_accounts b
  where b.bot_id = role_source_id;

  if found then
    -- a bot's address can be any mailbox, so mail sent there must not open a session: only
    -- a password sign-in, and the refresh of the session it started, get a token
    if coalesce(event ->> 'authentication_method', '') not in ('password', 'token_refresh') then
      return jsonb_build_object(
        'error', jsonb_build_object('http_code', 403, 'message', 'A bot can only sign in with its password.')
      );
    end if;

    -- jsonb_set returns null for a sql null value, hence the coalesce
    claims := jsonb_set(claims, '{bot_owner_id}', coalesce(to_jsonb(owner), 'null'::jsonb));
    role_source_id := case when is_cut_off then null else owner end;
  end if;

  select ua.role, ua.is_blocked
  into user_role, is_blocked
  from public.user_access ua
  where ua.user_id = role_source_id;

  if user_role is not null and not coalesce(is_blocked, false) then
    claims := jsonb_set(claims, '{user_role}', to_jsonb(user_role));
  else
    claims := jsonb_set(claims, '{user_role}', 'null'::jsonb);
  end if;

  event := jsonb_set(event, '{claims}', claims);
  return event;
end;
$$;

comment on function private.custom_access_token_hook(jsonb) is
  'auth hook: sets claims.user_role (the owner''s role for a bot, plus claims.bot_owner_id); null role when blocked or revoked; refuses a bot any sign-in but by password';

-- same trigger function as 20261113165332, plus: no profile or access row for a bot
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- a bot owns no data and must not appear in people lists. the server writes its
  -- bot_accounts row before creating the auth user
  if exists (select 1 from public.bot_accounts b where b.bot_id = new.id) then
    return new;
  end if;

  insert into public.users (
    id,
    email,
    username,
    first_name,
    last_name,
    phone,
    linkedin,
    upwork
  )
  values (
    new.id,
    new.email,
    coalesce(nullif(new.raw_user_meta_data ->> 'username', ''), new.email),
    coalesce(new.raw_user_meta_data ->> 'first_name', ''),
    coalesce(new.raw_user_meta_data ->> 'last_name', ''),
    nullif(new.raw_user_meta_data ->> 'phone', ''),
    nullif(new.raw_user_meta_data ->> 'linkedin', ''),
    nullif(new.raw_user_meta_data ->> 'upwork', '')
  );

  -- an account created already confirmed has no null -> set update for
  -- private.handle_user_confirmed() to catch, so record it here
  insert into public.user_access (user_id, is_confirmed)
  values (new.id, new.email_confirmed_at is not null);

  return new;
end;
$$;

-- same trigger function as 20261112100000, plus: an owner's confirmed email change revokes
-- their active bot, as a password change does: its address may sit under the old mailbox.
-- the owner can create a new bot afterwards.
-- security definer justification: unchanged. the trigger fires as supabase_auth_admin,
-- which may write neither public.users nor public.bot_accounts; it writes only rows keyed
-- by the changed user's id.
create or replace function public.handle_auth_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.users
  set email = new.email
  where id = new.id;

  -- the revoked bot is refused by private.is_not_blocked() and gets no role from the token
  -- hook from its next request on. a bot's own email change matches nothing here
  update public.bot_accounts
  set revoked_at = now()
  where owner_id = new.id
    and revoked_at is null;

  return new;
end;
$$;

revoke execute on function public.handle_auth_user_email_change() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- owner credential changes: a password change or a block revokes the bot
-- ---------------------------------------------------------------------------

-- revokes a person's bot and deletes its auth account. deleting the account ends its
-- sessions (refresh tokens go with it); the kept row makes private.effective_user_id()
-- refuse any access token issued earlier until it expires. revoking also frees the bot's
-- address, so the person can create a new bot with the default address. revoked bots are
-- included in the delete: revokeBot() deletes the auth account only after the revoke, so a
-- failure there leaves one that still holds the address. a bot's id matches no owner_id,
-- so a bot's own credential change revokes nothing.
-- security definer justification: its callers, the auth server (supabase_auth_admin) and
-- the admin who blocks someone (authenticated), may write neither public.bot_accounts nor
-- auth.users. it touches only the bots of the given person.
create or replace function private.revoke_owner_bots(target_owner_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.bot_accounts
  set revoked_at = now()
  where owner_id = target_owner_id
    and revoked_at is null;

  -- safety: deletes only auth accounts that are this person's bots. the profile check keeps
  -- a person's account out of reach even if a bot id matched it
  delete from auth.users u
  where u.id in (select b.bot_id from public.bot_accounts b where b.owner_id = target_owner_id)
    and not exists (select 1 from public.users p where p.id = u.id);
end;
$$;

comment on function private.revoke_owner_bots(uuid) is
  'revokes a person''s bot and deletes its auth account, ending its sessions';

revoke execute on function private.revoke_owner_bots(uuid) from public, anon, authenticated;

-- a stolen bot password or session must not outlive the owner's new password, so the bot
-- goes; the owner creates a new one.
-- security definer justification: see private.revoke_owner_bots
create or replace function private.handle_owner_password_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.revoke_owner_bots(new.id);

  return new;
end;
$$;

comment on function private.handle_owner_password_change() is
  'trigger: revokes the bot of a person whose password changed and deletes its auth account';

-- people are never deleted, they are blocked. after an unblock the person creates a new bot.
-- security definer justification: see private.revoke_owner_bots
create or replace function private.handle_owner_blocked()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.revoke_owner_bots(new.user_id);

  return new;
end;
$$;

comment on function private.handle_owner_blocked() is
  'trigger: revokes a blocked person''s bot and deletes its auth account';

revoke execute on function private.handle_owner_password_change() from public, anon, authenticated;
revoke execute on function private.handle_owner_blocked() from public, anon, authenticated;

create trigger on_auth_user_password_changed
  after update of encrypted_password on auth.users
  for each row
  when (old.encrypted_password is distinct from new.encrypted_password)
  execute function private.handle_owner_password_change();

create trigger on_user_access_blocked
  after update of is_blocked on public.user_access
  for each row
  when (new.is_blocked and not old.is_blocked)
  execute function private.handle_owner_blocked();

-- ---------------------------------------------------------------------------
-- checking a person's current password (before the server creates or resets their bot)
-- ---------------------------------------------------------------------------

-- failed checks per user, so a stolen session cannot guess the password through the
-- server. private is not exposed through the data api
create table private.password_check_failures (
  user_id uuid primary key references auth.users (id) on delete cascade,
  failed_count integer not null,
  window_started_at timestamptz not null
);

comment on table private.password_check_failures is
  'failed current-password checks per user, for public.check_user_password()';

-- no policies: only the security definer function below reads or writes it
alter table private.password_check_failures enable row level security;

-- safety: revokes only remove default privileges on this brand-new table
revoke all on table private.password_check_failures from public, anon, authenticated;

-- 'valid', 'invalid', or 'throttled' after 5 failures within 15 minutes (the password is not
-- checked then). the auth server stores bcrypt hashes; anything else is 'invalid'.
-- security definer justification: reads auth.users.encrypted_password and writes
-- private.password_check_failures, neither of which service_role reaches through the
-- data api. it answers only whether one candidate matches.
create or replace function public.check_user_password(target_user_id uuid, candidate text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  window_start timestamptz := now() - interval '15 minutes';
  recent_failures integer;
  stored_hash text;
begin
  select f.failed_count
  into recent_failures
  from private.password_check_failures f
  where f.user_id = target_user_id
    and f.window_started_at > window_start;

  if coalesce(recent_failures, 0) >= 5 then
    return 'throttled';
  end if;

  select u.encrypted_password
  into stored_hash
  from auth.users u
  where u.id = target_user_id;

  if stored_hash like '$2%' and extensions.crypt(candidate, stored_hash) = stored_hash then
    delete from private.password_check_failures f where f.user_id = target_user_id;
    return 'valid';
  end if;

  -- no row for an unknown user: the foreign key would refuse it
  if exists (select 1 from auth.users u where u.id = target_user_id) then
    insert into private.password_check_failures as f (user_id, failed_count, window_started_at)
    values (target_user_id, 1, now())
    on conflict (user_id) do update
    set failed_count = case when f.window_started_at > window_start then f.failed_count + 1 else 1 end,
        window_started_at = case when f.window_started_at > window_start then f.window_started_at else now() end;
  end if;

  return 'invalid';
end;
$$;

comment on function public.check_user_password(uuid, text) is
  'server only: whether candidate is the user''s current password; valid, invalid or throttled';

revoke execute on function public.check_user_password(uuid, text) from public, anon, authenticated;
grant execute on function public.check_user_password(uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- reads: evaluate "own" rows as the effective user
-- ---------------------------------------------------------------------------

-- the helpers below keep their original security definer justification; only auth.uid()
-- became private.effective_user_id()
create or replace function private.accessible_project_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select pm.project_id
  from public.project_members pm
  where pm.user_id = (select private.effective_user_id());
$$;

create or replace function private.responsible_project_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from public.projects p
  where p.manager_id = (select private.effective_user_id());
$$;

create or replace function private.managed_project_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select private.responsible_project_ids()
  union
  select pm.project_id
  from public.project_members pm
  where (select private.is_manager_or_admin())
    and pm.user_id = (select private.effective_user_id());
$$;

create or replace function private.is_project_manager(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.projects p
    where p.id = target_project_id
      and p.manager_id = (select private.effective_user_id())
  )
  or (
    (select private.is_manager_or_admin())
    and exists (
      select 1
      from public.project_members pm
      where pm.project_id = target_project_id
        and pm.user_id = (select private.effective_user_id())
    )
  );
$$;

create or replace function private.is_project_member(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.project_members pm
    where pm.project_id = target_project_id
      and pm.user_id = (select private.effective_user_id())
  );
$$;

-- same function as 20261128145140 with the caller resolved through effective_user_id()
create or replace function public.get_project_people()
returns table (
  id uuid,
  first_name text,
  last_name text,
  email text,
  role public.user_role,
  positions jsonb,
  is_confirmed boolean,
  is_blocked boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with visible_projects as (
    select p.id, p.manager_id
    from public.projects p
    where p.manager_id = (select private.effective_user_id())
      or exists (
        select 1
        from public.project_members pm
        where pm.project_id = p.id
          and pm.user_id = (select private.effective_user_id())
      )
  )
  select
    u.id,
    u.first_name,
    u.last_name,
    case
      when (select private.is_manager_or_admin())
        or u.id = (select private.effective_user_id())
        or nullif(btrim(u.first_name), '') is null
        or nullif(btrim(u.last_name), '') is null
      then u.email
    end as email,
    ua.role,
    u.positions,
    ua.is_confirmed,
    ua.is_blocked
  from public.users u
  join public.user_access ua on ua.user_id = u.id
  where (select private.is_secure())
    and (select auth.uid()) is not null
    and (
      (select private.is_manager_or_admin())
      or u.id = (select private.effective_user_id())
      or exists (select 1 from visible_projects vp where vp.manager_id = u.id)
      or exists (
        select 1
        from public.project_members pm
        join visible_projects vp on vp.id = pm.project_id
        where pm.user_id = u.id
      )
    );
$$;

alter policy "users can view own profile"
  on public.users
  using ((select private.effective_user_id()) = id);

alter policy "user_access_select_own"
  on public.user_access
  using (user_id = (select private.effective_user_id()));

alter policy "projects_select_visible"
  on public.projects
  using (
    (select private.is_admin())
    or manager_id = (select private.effective_user_id())
    or id in (select private.accessible_project_ids())
  );

alter policy "project_rates_select_visible"
  on public.project_rates
  using (
    user_id = (select private.effective_user_id())
    or (select private.is_admin())
    or project_id in (select private.responsible_project_ids())
  );

alter policy "trackers_select_own_or_management"
  on public.trackers
  using (
    user_id = (select private.effective_user_id())
    or (select private.is_admin())
    or (
      (select private.is_manager_or_admin())
      and project_id in (select private.managed_project_ids())
    )
  );

alter policy "leave_requests_select_own_or_management"
  on public.leave_requests
  using (
    user_id = (select private.effective_user_id())
    or (select private.is_manager_or_admin())
  );

alter policy "leave_allowances_select_own_or_management"
  on public.leave_allowances
  using (
    user_id = (select private.effective_user_id())
    or (select private.is_manager_or_admin())
  );

alter policy "avatars_select_own"
  on storage.objects
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select private.effective_user_id())::text
  );

-- ---------------------------------------------------------------------------
-- writes: refused for bots
-- ---------------------------------------------------------------------------

-- restrictive, so no permissive policy (present or future) can let a bot write.
-- every new public table needs the same three policies; supabase/tests/database
-- /rls-enabled.test.sql fails without them
do $$
declare
  target text;
begin
  foreach target in array array[
    'public.users',
    'public.user_access',
    'public.projects',
    'public.project_members',
    'public.project_rates',
    'public.trackers',
    'public.tracker_reviews',
    'public.leave_requests',
    'public.leave_allowances',
    'public.invoices',
    'public.invoice_lines',
    'public.bot_accounts',
    'storage.objects'
  ]
  loop
    execute pg_catalog.format(
      'create policy "bot is read only: insert" on %s as restrictive for insert to authenticated '
      'with check (not (select private.is_bot()))',
      target
    );
    execute pg_catalog.format(
      'create policy "bot is read only: update" on %s as restrictive for update to authenticated '
      'using (not (select private.is_bot())) with check (not (select private.is_bot()))',
      target
    );
    execute pg_catalog.format(
      'create policy "bot is read only: delete" on %s as restrictive for delete to authenticated '
      'using (not (select private.is_bot()))',
      target
    );
  end loop;
end;
$$;

-- backstop behind those policies: the data api runs this before every request, and a bot's
-- transaction becomes read only. that also covers security definer functions, which skip rls
create or replace function private.pre_request()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if private.is_bot() then
    perform pg_catalog.set_config('transaction_read_only', 'on', true);
  end if;
end;
$$;

comment on function private.pre_request() is 'data api pre-request hook: bot requests are read only';

grant execute on function private.pre_request() to anon, authenticated, service_role;

alter role authenticator set pgrst.db_pre_request = 'private.pre_request';

notify pgrst, 'reload config';
