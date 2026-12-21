-- migration: grant live_banked_minutes to authenticated
-- purpose: security-invoker live tracker rpcs call private.live_banked_minutes as the
--   signed-in user; without execute they fail with permission denied.
-- affected objects: grant on private.live_banked_minutes(public.trackers, timestamptz, text)
-- special risks: none — read-only helper, no table access.

grant execute on function private.live_banked_minutes(public.trackers, timestamptz, text) to authenticated;
