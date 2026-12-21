begin;

select plan(2);

select is_empty(
  $$ select c.relname::text
     from pg_catalog.pg_class c
     join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind = 'r'
       and not c.relrowsecurity $$,
  'every table in the public schema has row level security enabled'
);

-- bots are read only: a new table needs the three restrictive policies
-- (see 20261221084200_create_bot_accounts.sql)
select is_empty(
  $$ select c.relname::text || ' ' || operation.cmd
     from pg_catalog.pg_class c
     join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     cross join (values ('INSERT'), ('UPDATE'), ('DELETE')) as operation(cmd)
     where n.nspname = 'public'
       and c.relkind in ('r', 'p')
       and not exists (
         select 1
         from pg_catalog.pg_policies p
         where p.schemaname = 'public'
           and p.tablename = c.relname
           and p.cmd = operation.cmd
           and p.permissive = 'RESTRICTIVE'
           and coalesce(p.with_check, p.qual) ~ 'is_bot'
       ) $$,
  'every table in the public schema refuses writes from bots'
);

select * from finish();

rollback;
