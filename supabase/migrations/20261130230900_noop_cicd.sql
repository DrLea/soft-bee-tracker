-- migration: no-op to verify the database deploy workflow
-- purpose: give ci and the manual deploy a migration to apply without changing schema or data
-- affected objects: none
-- special risks: none

select 1;
