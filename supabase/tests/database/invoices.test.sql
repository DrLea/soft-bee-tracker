begin;

select plan(56);

-- returns the hint of the error a statement raises (null when it succeeds).
create function pg_temp.error_hint(statement text)
returns text
language plpgsql
as $fn$
declare
  error_hint text;
begin
  execute statement;
  return null;
exception when others then
  get stacked diagnostics error_hint = pg_exception_hint;
  return error_hint;
end;
$fn$;

select is(private.person_display_name(' Ada ', ' Lovelace ', 'ada@softbee.dev'), 'Ada Lovelace', 'both name parts are trimmed and joined');
select is(private.person_display_name(' Ada ', '', 'ada@softbee.dev'), 'ada@softbee.dev', 'a first name alone falls back to the email');
select is(private.person_display_name('', ' Adminson ', 'ada@softbee.dev'), 'ada@softbee.dev', 'a last name alone falls back to the email');
select is(private.person_display_name(' ', ' ', 'ada@softbee.dev'), 'ada@softbee.dev', 'email is used when both name parts are blank');
select is(private.person_display_name('Ada', '', null), 'Ada', 'a remaining name part is kept when the email is null');

-- seeded users:
--   a01 → admin,   a02 → manager (responsible for b01–b03),   a03 → worker (Wim Workerman)
-- seeded projects:
--   b01 → 'Website Redesign', b02 → 'Mobile App', b03 → 'Internal Operations'
--
-- membership is project_members; project_rates.rate is nullable and is not inserted
-- directly. all test data lives in 2001 so it never overlaps real entries.

-- ---------------------------------------------------------------------------
-- extra users and project for permission and isolation tests
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data)
values
  ('00000000-0000-0000-0000-00000000c001', 'worker2@invoice.test',  '{"username": "inv-worker-two"}'),
  ('00000000-0000-0000-0000-00000000c002', 'manager2@invoice.test', '{"username": "inv-manager-two"}'),
  ('00000000-0000-0000-0000-00000000c003', 'manager3@invoice.test', '{"username": "inv-manager-three"}');

update public.user_access set role = 'manager'
where user_id in (
  '00000000-0000-0000-0000-00000000c002',
  '00000000-0000-0000-0000-00000000c003'
);

-- a second project whose responsible person is manager-two (not the seeded manager a02).
-- the projects trigger adds manager-two as a member, with a null rate row.
insert into public.projects (id, name, client, type, manager_id)
values ('00000000-0000-0000-0000-00000000d001', 'Invoice Test Project', 'Test Corp', 'time_material', '00000000-0000-0000-0000-00000000c002');

insert into public.project_members (project_id, user_id)
values
  ('00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-000000000a03'),
  ('00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000c001');

update public.project_rates
set rate = rates.rate
from (
  values
    ('00000000-0000-0000-0000-000000000a03'::uuid, 100.00),
    ('00000000-0000-0000-0000-00000000c001'::uuid, 80.00)
) as rates (user_id, rate)
where project_rates.project_id = '00000000-0000-0000-0000-00000000d001'
  and project_rates.user_id = rates.user_id;

-- approved tracker entries for the main test project in 2001
insert into public.trackers (id, date, duration_minutes, status, project_id, user_id)
values
  -- worker a03: 90 minutes (1.5 h) at 100.00 → line = 150.00
  ('00000000-0000-0000-0000-00000000e001', '2001-01-10', 90, 'approved', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-000000000a03'),
  -- worker-two: 40 minutes (two 20-min entries) at 80.00 → grouped line = 0.67 (40 × 80 / 60, rounded)
  ('00000000-0000-0000-0000-00000000e002', '2001-01-11', 20, 'approved', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000c001'),
  ('00000000-0000-0000-0000-00000000e003', '2001-01-12', 20, 'approved', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000c001'),
  -- should be excluded: new, rejected, out of period, zero minutes, still live
  ('00000000-0000-0000-0000-00000000e004', '2001-01-10', 60, 'new',      '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-000000000a03'),
  ('00000000-0000-0000-0000-00000000e005', '2001-01-10', 60, 'rejected', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-000000000a03'),
  ('00000000-0000-0000-0000-00000000e006', '2001-02-01', 60, 'approved', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-000000000a03'),
  ('00000000-0000-0000-0000-00000000e007', '2001-01-10',  0, 'approved', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-000000000a03');

-- still-running live entry (is_live + live_status = 'start')
insert into public.trackers (id, date, duration_minutes, is_live, live_status, status, project_id, user_id)
values ('00000000-0000-0000-0000-00000000e008', '2001-01-10', 30, true, 'start', 'approved', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-000000000a03');

-- ---------------------------------------------------------------------------
-- helper: call create_invoice as the seeded manager-two (responsible for d001)
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-00000000c002","role":"authenticated","user_role":"manager"}',
  true);

-- ===========================
-- 1. Successful invoice creation
-- ===========================
create temp table created_invoice on commit drop as
select public.create_invoice(
  '00000000-0000-0000-0000-00000000d001',
  '2001-01-01',
  '2001-01-31'
) as id;

grant select on created_invoice to authenticated;

-- invoice header exists
select isnt(
  (select id from created_invoice),
  null,
  'create_invoice returns a uuid'
);

select is(
  (select project_id::text from public.invoices where id = (select id from created_invoice)),
  '00000000-0000-0000-0000-00000000d001',
  'invoice is linked to the correct project'
);

select is(
  (select project_name from public.invoices where id = (select id from created_invoice)),
  'Invoice Test Project',
  'project_name is snapshotted'
);

select is(
  (select client_name from public.invoices where id = (select id from created_invoice)),
  'Test Corp',
  'client_name is snapshotted'
);

select is(
  (select currency from public.invoices where id = (select id from created_invoice)),
  'USD',
  'currency defaults to USD'
);

-- manager-two signed up with no first or last name, so the snapshot uses the email
select is(
  (select issuer_name from public.invoices where id = (select id from created_invoice)),
  'manager2@invoice.test',
  'issuer name falls back to email when a name is missing'
);

select ok(
  (select number from public.invoices where id = (select id from created_invoice)) ~ '^INV-\d{4}-\d{4}$',
  'invoice number matches INV-YYYY-NNNN format'
);

-- ===========================
-- 2. Line items and calculations
-- ===========================

-- worker a03: 90 min × 100.00 / 60 = 150.00
select is(
  (select amount from public.invoice_lines
   where invoice_id = (select id from created_invoice)
     and user_id = '00000000-0000-0000-0000-000000000a03'),
  150.00,
  '90 min at 100.00/h = 150.00 (1.5 h, fractional, no premature rounding)'
);

select is(
  (select hours from public.invoice_lines
   where invoice_id = (select id from created_invoice)
     and user_id = '00000000-0000-0000-0000-000000000a03'),
  1.5000,
  'hours stored as exact fractional value (90 / 60 = 1.5)'
);

-- worker-two: 40 min × 80.00 / 60 = 53.33 (rounded half-away-from-zero)
select is(
  (select amount from public.invoice_lines
   where invoice_id = (select id from created_invoice)
     and user_id = '00000000-0000-0000-0000-00000000c001'),
  53.33,
  '40 min at 80.00/h = 53.33 (two entries summed before rounding)'
);

select is(
  (select minutes from public.invoice_lines
   where invoice_id = (select id from created_invoice)
     and user_id = '00000000-0000-0000-0000-00000000c001'),
  40,
  'two 20-min entries are grouped into one 40-min line'
);

-- invoice total = sum of rounded line amounts
select is(
  (select total from public.invoices where id = (select id from created_invoice)),
  203.33,
  'total = 150.00 + 53.33 = 203.33'
);

-- two lines in total
select is(
  (select count(*)::int from public.invoice_lines where invoice_id = (select id from created_invoice)),
  2,
  'two lines: one per developer'
);

select is(
  (select developer_name from public.invoice_lines
   where invoice_id = (select id from created_invoice)
     and user_id = '00000000-0000-0000-0000-000000000a03'),
  'Wim Workerman',
  'developer with both names is snapshotted as the full name'
);

select is(
  (select developer_name from public.invoice_lines
   where invoice_id = (select id from created_invoice)
     and user_id = '00000000-0000-0000-0000-00000000c001'),
  'worker2@invoice.test',
  'developer with no name is snapshotted as the email'
);

-- ===========================
-- 3. Tracker entries are linked
-- ===========================
select is(
  (select count(*)::int from public.trackers
   where invoice_id = (select id from created_invoice)),
  3,
  'exactly 3 entries are linked to the invoice (e001, e002, e003)'
);

select is(
  (select invoice_id::text from public.trackers where id = '00000000-0000-0000-0000-00000000e001'),
  (select id::text from created_invoice),
  'approved in-period entry is linked'
);

-- ===========================
-- 4. Excluded entries remain unlinked
-- ===========================
select is(
  (select invoice_id from public.trackers where id = '00000000-0000-0000-0000-00000000e004'),
  null,
  'new entry is not linked'
);

select is(
  (select invoice_id from public.trackers where id = '00000000-0000-0000-0000-00000000e005'),
  null,
  'rejected entry is not linked'
);

select is(
  (select invoice_id from public.trackers where id = '00000000-0000-0000-0000-00000000e006'),
  null,
  'out-of-period entry is not linked'
);

select is(
  (select invoice_id from public.trackers where id = '00000000-0000-0000-0000-00000000e007'),
  null,
  'zero-minute entry is not linked'
);

select is(
  (select invoice_id from public.trackers where id = '00000000-0000-0000-0000-00000000e008'),
  null,
  'still-running live entry is not linked'
);

-- ===========================
-- 5. Snapshot immutability — changes to source data do not alter the invoice
-- ===========================
-- a trusted session may still repair rows. an authenticated user may not: the
-- review guard locks approved entries, and the invoice guard locks billed ones.
reset role;
-- reset role keeps request.jwt.claims, and auth.uid() reads that claim
select set_config('request.jwt.claims', '{}', true);

update public.trackers set duration_minutes = 999
where id = '00000000-0000-0000-0000-00000000e001';

update public.project_rates
set rate = 999.99
where project_id = '00000000-0000-0000-0000-00000000d001'
  and user_id = '00000000-0000-0000-0000-000000000a03';

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-00000000c002","role":"authenticated","user_role":"manager"}',
  true);

select is(
  (select amount from public.invoice_lines
   where invoice_id = (select id from created_invoice)
     and user_id = '00000000-0000-0000-0000-000000000a03'),
  150.00,
  'line amount is unchanged after tracker minutes were modified'
);

select is(
  (select total from public.invoices where id = (select id from created_invoice)),
  203.33,
  'invoice total is unchanged after billing rate was modified'
);

-- ===========================
-- 6. Duplicate billing protection — same period returns an error
-- ===========================
select throws_ok(
  $$select public.create_invoice(
      '00000000-0000-0000-0000-00000000d001',
      '2001-01-01',
      '2001-01-31'
    )$$,
  'P0002',
  null,
  'second create for the same period raises no_data_found (all entries already billed)'
);

-- ===========================
-- 7. Error cases
-- ===========================

-- fixture writes run as the table owner: authenticated cannot insert an approved
-- entry (review guard) or insert a project_rates row (membership owns that).
reset role;
-- reset role keeps request.jwt.claims, and auth.uid() reads that claim
select set_config('request.jwt.claims', '{}', true);

insert into public.projects (id, name, client, type, manager_id)
values ('00000000-0000-0000-0000-00000000d002', 'Empty Project', 'Nobody', 'time_material', '00000000-0000-0000-0000-00000000c002');

insert into public.trackers (date, duration_minutes, status, project_id, user_id)
values ('2001-01-10', 60, 'new', '00000000-0000-0000-0000-00000000d002', '00000000-0000-0000-0000-000000000a03');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-00000000c002","role":"authenticated","user_role":"manager"}',
  true);

select throws_ok(
  $$select public.create_invoice(
      '00000000-0000-0000-0000-00000000d002',
      '2001-01-01',
      '2001-01-31'
    )$$,
  'P0002',
  null,
  'no approved entries raises no_data_found'
);

reset role;
-- reset role keeps request.jwt.claims, and auth.uid() reads that claim
select set_config('request.jwt.claims', '{}', true);

insert into public.projects (id, name, client, type, manager_id)
values ('00000000-0000-0000-0000-00000000d003', 'No Rate Project', 'Nobody', 'time_material', '00000000-0000-0000-0000-00000000c002');

insert into public.project_members (project_id, user_id)
values ('00000000-0000-0000-0000-00000000d003', '00000000-0000-0000-0000-000000000a03');

update public.project_rates
set rate = 0
where project_id = '00000000-0000-0000-0000-00000000d003'
  and user_id = '00000000-0000-0000-0000-000000000a03';

insert into public.trackers (date, duration_minutes, status, project_id, user_id)
values ('2001-01-10', 60, 'approved', '00000000-0000-0000-0000-00000000d003', '00000000-0000-0000-0000-000000000a03');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-00000000c002","role":"authenticated","user_role":"manager"}',
  true);

select throws_like(
  $$select public.create_invoice(
      '00000000-0000-0000-0000-00000000d003',
      '2001-01-01',
      '2001-01-31'
    )$$,
  '%a client billing rate is missing for%',
  'zero billing rate raises a descriptive error including the developer name'
);

-- membership creates the rate row with rate null until someone sets it
reset role;
-- reset role keeps request.jwt.claims, and auth.uid() reads that claim
select set_config('request.jwt.claims', '{}', true);

insert into public.projects (id, name, client, type, manager_id)
values ('00000000-0000-0000-0000-00000000d005', 'Unset Rate Project', 'Nobody', 'time_material', '00000000-0000-0000-0000-00000000c002');

insert into public.project_members (project_id, user_id)
values ('00000000-0000-0000-0000-00000000d005', '00000000-0000-0000-0000-000000000a03');

insert into public.trackers (date, duration_minutes, status, project_id, user_id)
values ('2001-01-10', 60, 'approved', '00000000-0000-0000-0000-00000000d005', '00000000-0000-0000-0000-000000000a03');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-00000000c002","role":"authenticated","user_role":"manager"}',
  true);

select throws_like(
  $$select public.create_invoice(
      '00000000-0000-0000-0000-00000000d005',
      '2001-01-01',
      '2001-01-31'
    )$$,
  '%a client billing rate is missing for: Wim Workerman%',
  'a null client rate is missing, and the error names the developer'
);

-- period_start > period_end
select throws_ok(
  $$select public.create_invoice(
      '00000000-0000-0000-0000-00000000d001',
      '2001-02-01',
      '2001-01-01'
    )$$,
  '23514',
  null,
  'inverted period raises check_violation'
);

-- ===========================
-- 8. Access control
-- ===========================

-- worker cannot create an invoice
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000a03","role":"authenticated","user_role":"worker"}',
  true);

select throws_ok(
  $$select public.create_invoice(
      '00000000-0000-0000-0000-00000000d001',
      '2001-06-01',
      '2001-06-30'
    )$$,
  '42501',
  null,
  'a worker cannot create an invoice'
);

-- a manager who is neither responsible nor assigned cannot create an invoice
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000a02","role":"authenticated","user_role":"manager"}',
  true);

select throws_ok(
  $$select public.create_invoice(
      '00000000-0000-0000-0000-00000000d001',
      '2001-06-01',
      '2001-06-30'
    )$$,
  '42501',
  null,
  'a manager who is not assigned to the project cannot create an invoice'
);

-- responsible manager can read their invoice
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-00000000c002","role":"authenticated","user_role":"manager"}',
  true);

select isnt(
  (select id from public.invoices where id = (select id from created_invoice)),
  null,
  'the responsible manager can select their invoice'
);

-- other manager cannot read it
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000a02","role":"authenticated","user_role":"manager"}',
  true);

select is(
  (select count(*)::int from public.invoices where id = (select id from created_invoice)),
  0,
  'a manager who is not assigned to the project cannot see the invoice'
);

-- worker cannot read it either
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000a03","role":"authenticated","user_role":"worker"}',
  true);

select is(
  (select count(*)::int from public.invoices where id = (select id from created_invoice)),
  0,
  'a worker cannot see the invoice'
);

-- admin can read and create invoices on any project
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000a01","role":"authenticated","user_role":"admin"}',
  true);

select isnt(
  (select id from public.invoices where id = (select id from created_invoice)),
  null,
  'an admin can select any invoice'
);

-- add a fresh approved entry for the admin's creation test
reset role;
-- reset role keeps request.jwt.claims, and auth.uid() reads that claim
select set_config('request.jwt.claims', '{}', true);

insert into public.trackers (date, duration_minutes, status, project_id, user_id)
values ('2001-03-10', 60, 'approved', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-000000000a03');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000a01","role":"authenticated","user_role":"admin"}',
  true);

select lives_ok(
  $$select public.create_invoice(
      '00000000-0000-0000-0000-00000000d001',
      '2001-03-01',
      '2001-03-31'
    )$$,
  'an admin can create an invoice for any project'
);

-- a manager assigned to the project, but not its responsible person, may invoice it
reset role;
-- reset role keeps request.jwt.claims, and auth.uid() reads that claim
select set_config('request.jwt.claims', '{}', true);

insert into public.project_members (project_id, user_id)
values ('00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000c003');

insert into public.trackers (date, duration_minutes, status, project_id, user_id)
values ('2001-05-10', 60, 'approved', '00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-000000000a03');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-00000000c003","role":"authenticated","user_role":"manager"}',
  true);

create temp table assigned_invoice on commit drop as
select public.create_invoice(
  '00000000-0000-0000-0000-00000000d001',
  '2001-05-01',
  '2001-05-31'
) as id;

grant select on assigned_invoice to authenticated;

select isnt(
  (select id from assigned_invoice),
  null,
  'a manager assigned to the project can create an invoice'
);

select isnt(
  (select id from public.invoices where id = (select id from assigned_invoice)),
  null,
  'a manager assigned to the project can read that invoice'
);

-- ===========================
-- 9. Guard trigger: an invoiced entry stays linked
-- ===========================
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-00000000c002","role":"authenticated","user_role":"manager"}',
  true);

select is(
  pg_temp.error_hint($$update public.trackers set status = 'new', review_note = 'billed already' where id = '00000000-0000-0000-0000-00000000e001'$$),
  'invoice.entry_locked',
  'undoing the review of an invoiced entry is refused'
);

select is(
  pg_temp.error_hint($$update public.trackers set duration_minutes = 30 where id = '00000000-0000-0000-0000-00000000e001'$$),
  'invoice.entry_locked',
  'editing an invoiced entry is refused'
);

select is(
  pg_temp.error_hint($$delete from public.trackers where id = '00000000-0000-0000-0000-00000000e001'$$),
  'invoice.entry_locked',
  'deleting an invoiced entry is refused'
);

select throws_ok(
  $$update public.trackers
    set invoice_id = null
    where id = '00000000-0000-0000-0000-00000000e001'$$,
  '23514',
  null,
  'clearing invoice_id directly is blocked by the guard trigger'
);

select is(
  pg_temp.error_hint($$insert into public.trackers (date, duration_minutes, project_id, user_id, invoice_id)
    values (
      '2001-01-15',
      30,
      '00000000-0000-0000-0000-00000000d001',
      '00000000-0000-0000-0000-000000000a03',
      (select id from created_invoice)
    )$$),
  'invoice.direct_write',
  'inserting a time entry already linked to an invoice is refused'
);

-- ===========================
-- 10. Direct insert into invoices is denied (no insert policy)
-- ===========================
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-00000000c002","role":"authenticated","user_role":"manager"}',
  true);

select throws_ok(
  $$insert into public.invoices (number, issue_date, project_id, project_name, client_name,
      period_start, period_end, issuer_id, issuer_name, issuer_email, currency, total)
    values ('INV-DIRECT', '2001-01-01', '00000000-0000-0000-0000-00000000d001',
      'x', 'y', '2001-01-01', '2001-01-31', '00000000-0000-0000-0000-00000000c002',
      'x', 'x@x.com', 'USD', 0)$$,
  '42501',
  null,
  'direct insert into invoices is denied for authenticated role'
);

-- ===========================
-- 11. anon has no execute privilege
-- ===========================
reset role;
-- reset role keeps request.jwt.claims, and auth.uid() reads that claim
select set_config('request.jwt.claims', '{}', true);

select ok(
  not has_function_privilege('anon', 'public.create_invoice(uuid, date, date)', 'execute'),
  'anon cannot call create_invoice'
);

-- ===========================
-- 12. Small rounding edge case: 30 min at 0.01 = 0.01 (not 0.00)
-- ===========================
-- use the seeded project b01/a03 (rate = 45.00 after the rate-change reverts below
-- — actually it was updated to 999.99 above, so we insert a fresh trackers row and
-- test via a dedicated project to keep the scenario clean)

-- project d004: worker with 30 min at 0.01/h
insert into public.projects (id, name, client, type, manager_id)
values ('00000000-0000-0000-0000-00000000d004', 'Tiny Rate Project', 'Penny Inc', 'time_material', '00000000-0000-0000-0000-00000000c002');

insert into public.project_members (project_id, user_id)
values ('00000000-0000-0000-0000-00000000d004', '00000000-0000-0000-0000-000000000a03');

update public.project_rates
set rate = 0.01
where project_id = '00000000-0000-0000-0000-00000000d004'
  and user_id = '00000000-0000-0000-0000-000000000a03';

insert into public.trackers (date, duration_minutes, status, project_id, user_id)
values ('2001-04-10', 30, 'approved', '00000000-0000-0000-0000-00000000d004', '00000000-0000-0000-0000-000000000a03');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-00000000c002","role":"authenticated","user_role":"manager"}',
  true);

create temp table tiny_inv on commit drop as
select public.create_invoice('00000000-0000-0000-0000-00000000d004', '2001-04-01', '2001-04-30') as id;

grant select on tiny_inv to authenticated;

select is(
  (select amount from public.invoice_lines where invoice_id = (select id from tiny_inv)),
  0.01,
  '30 min at 0.01/h rounds to 0.01 (not 0.00)'
);

-- ===========================
-- 13. Concurrent calls bill the same entries once
-- ===========================
-- create_invoice locks candidate rows with for update. the overlapping call
-- blocks on that lock; once the first transaction commits, read committed
-- evaluates invoice_id is null again and the billed rows drop out.
-- this file never commits, so the fixture is inserted and removed on a second
-- connection. loopback is trust in the local database, so the connection
-- string has no password.

reset role;
-- reset role keeps request.jwt.claims, and auth.uid() reads that claim
select set_config('request.jwt.claims', '{}', true);

create extension if not exists dblink with schema extensions;

create function pg_temp.disconnect_invoice_race()
returns void
language plpgsql
as $fn$
declare
  connection_name text;
begin
  for connection_name in
    select candidate
    from unnest(coalesce(extensions.dblink_get_connections(), '{}'::text[])) as candidate
    where candidate in ('invoice_setup', 'invoice_lock', 'invoice_race')
  loop
    perform extensions.dblink_disconnect(connection_name);
  end loop;
end;
$fn$;

create function pg_temp.clear_invoice_race_fixture()
returns void
language plpgsql
as $fn$
begin
  if not ('invoice_setup' = any (coalesce(extensions.dblink_get_connections(), '{}'::text[]))) then
    perform extensions.dblink_connect(
      'invoice_setup',
      'host=127.0.0.1 dbname=postgres user=supabase_admin connect_timeout=5 application_name=invoice_setup'
    );
  end if;

  perform extensions.dblink_exec('invoice_setup', 'set statement_timeout = ''15s''');
  perform extensions.dblink_exec('invoice_setup', $q$
    do $body$
    begin
      delete from public.trackers
      where project_id = '00000000-0000-0000-0000-00000000d010';

      delete from public.invoices
      where project_id = '00000000-0000-0000-0000-00000000d010';

      delete from public.projects
      where id = '00000000-0000-0000-0000-00000000d010';
    end;
    $body$;
  $q$);
end;
$fn$;

-- opens two sessions. the lock session holds the tracker row, then invoices it.
-- the race session is already inside create_invoice, blocked on that row.
create function pg_temp.invoice_concurrency_result()
returns table (
  saw_lock_wait boolean,
  winner_id uuid,
  race_sqlstate text,
  invoice_count integer,
  linked_invoice_id uuid
)
language plpgsql
as $fn$
declare
  billed_project_id uuid := '00000000-0000-0000-0000-00000000d010';
  billed_tracker_id uuid := '00000000-0000-0000-0000-00000000e010';
  manager_id uuid := '00000000-0000-0000-0000-000000000a02';
  worker_id uuid := '00000000-0000-0000-0000-000000000a03';
  manager_claims text := '{"sub":"00000000-0000-0000-0000-000000000a02","role":"authenticated","user_role":"manager"}';
  locked_count integer;
  raced_id uuid;
  attempt integer;
begin
  perform pg_temp.disconnect_invoice_race();
  perform pg_temp.clear_invoice_race_fixture();

  perform extensions.dblink_exec(
    'invoice_setup',
    format($q$
      do $body$
      begin
        insert into public.projects (id, name, client, type, manager_id)
        values (%L, 'Invoice Concurrency Project', 'Race Corp', 'time_material', %L);

        insert into public.project_members (project_id, user_id)
        values (%L, %L);

        update public.project_rates
        set rate = 100
        where project_id = %L
          and user_id = %L;

        insert into public.trackers (id, date, duration_minutes, status, project_id, user_id)
        values (%L, '2001-07-10', 60, 'approved', %L, %L);
      end;
      $body$;
    $q$,
      billed_project_id, manager_id,
      billed_project_id, worker_id,
      billed_project_id, worker_id,
      billed_tracker_id, billed_project_id, worker_id)
  );

  perform extensions.dblink_connect(
    'invoice_lock',
    'host=127.0.0.1 dbname=postgres user=supabase_admin connect_timeout=5 application_name=invoice_lock'
  );
  perform extensions.dblink_exec('invoice_lock', 'set lock_timeout = ''8s''');
  perform extensions.dblink_exec('invoice_lock', 'set statement_timeout = ''15s''');
  perform extensions.dblink_exec('invoice_lock', 'begin');

  -- lock as the table owner before switching role, so rls cannot skip the row
  select count(*) into locked_count
  from extensions.dblink(
    'invoice_lock',
    format('select id from public.trackers where id = %L for update', billed_tracker_id)
  ) as locked(id uuid);

  if locked_count <> 1 then
    raise exception 'concurrency fixture did not lock the tracker row';
  end if;

  perform *
  from extensions.dblink(
    'invoice_lock',
    format('select set_config(%L, %L, true)', 'request.jwt.claims', manager_claims)
  ) as configured(value text);
  perform extensions.dblink_exec('invoice_lock', 'set local role authenticated');

  perform extensions.dblink_connect(
    'invoice_race',
    'host=127.0.0.1 dbname=postgres user=supabase_admin connect_timeout=5 application_name=invoice_race'
  );
  perform extensions.dblink_exec('invoice_race', 'set lock_timeout = ''8s''');
  perform extensions.dblink_exec('invoice_race', 'set statement_timeout = ''15s''');
  -- session-level: the next statement on this connection is the async call
  perform *
  from extensions.dblink(
    'invoice_race',
    format('select set_config(%L, %L, false)', 'request.jwt.claims', manager_claims)
  ) as configured(value text);
  perform extensions.dblink_exec('invoice_race', 'set role authenticated');
  perform extensions.dblink_send_query(
    'invoice_race',
    format(
      'select public.create_invoice(%L, %L, %L)',
      billed_project_id, '2001-07-01', '2001-07-31'
    )
  );

  saw_lock_wait := false;
  for attempt in 1..100 loop
    if exists (
      select 1
      from pg_stat_activity
      where application_name = 'invoice_race'
        and state = 'active'
        and wait_event_type = 'Lock'
    ) then
      saw_lock_wait := true;
      exit;
    end if;

    if extensions.dblink_is_busy('invoice_race') = 0 then
      exit;
    end if;

    perform pg_catalog.pg_sleep(0.05);
  end loop;

  if saw_lock_wait then
    select created.id into winner_id
    from extensions.dblink(
      'invoice_lock',
      format(
        'select public.create_invoice(%L, %L, %L)',
        billed_project_id, '2001-07-01', '2001-07-31'
      )
    ) as created(id uuid);
    perform extensions.dblink_exec('invoice_lock', 'commit');
  else
    perform extensions.dblink_exec('invoice_lock', 'rollback');
  end if;

  begin
    select raced.id into raced_id
    from extensions.dblink_get_result('invoice_race') as raced(id uuid);

    if raced_id is not null then
      race_sqlstate := '00000';
    end if;
  exception when others then
    get stacked diagnostics race_sqlstate = returned_sqlstate;
  end;

  select count(*)::integer into invoice_count
  from public.invoices
  where invoices.project_id = billed_project_id;

  select trackers.invoice_id into linked_invoice_id
  from public.trackers
  where trackers.id = billed_tracker_id;

  begin
    perform * from extensions.dblink_get_result('invoice_race', false) as drained(id uuid);
  exception when others then
    null;
  end;

  perform pg_temp.clear_invoice_race_fixture();
  perform pg_temp.disconnect_invoice_race();
  return next;
exception when others then
  -- an aborted lock transaction keeps its row lock until rollback. drop that
  -- lock before deleting the fixture, or the delete waits forever.
  begin
    if 'invoice_lock' = any (coalesce(extensions.dblink_get_connections(), '{}'::text[])) then
      begin
        perform extensions.dblink_exec('invoice_lock', 'rollback');
      exception when others then
        perform extensions.dblink_disconnect('invoice_lock');
      end;
    end if;

    if 'invoice_race' = any (coalesce(extensions.dblink_get_connections(), '{}'::text[])) then
      begin
        perform * from extensions.dblink_get_result('invoice_race', false) as raced(id uuid);
      exception when others then
        null;
      end;
    end if;

    perform pg_temp.clear_invoice_race_fixture();
    perform pg_temp.disconnect_invoice_race();
  exception when others then
    null;
  end;
  raise;
end;
$fn$;

create temp table race_result on commit drop as
select * from pg_temp.invoice_concurrency_result();

select ok(
  (select saw_lock_wait from race_result),
  'the overlapping create_invoice waits on the row lock'
);

select isnt(
  (select winner_id from race_result),
  null,
  'the call that held the lock saves an invoice'
);

select is(
  (select race_sqlstate from race_result),
  'P0002',
  'the waiting create_invoice finds the entries already billed'
);

select is(
  (select invoice_count from race_result),
  1,
  'two overlapping create_invoice calls save one invoice'
);

select is(
  (select linked_invoice_id::text from race_result),
  (select winner_id::text from race_result),
  'the approved entry stays linked to the invoice that won the race'
);

select * from finish();

rollback;
