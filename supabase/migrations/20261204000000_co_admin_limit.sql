-- =============================================================
-- Co-admins (共同管理者): at most 3 per team.
--
-- The role already exists: team_members.role = 'admin' (since 20261107000000_init). Admins can create / edit /
-- delete events (private.is_team_admin) and manage the join link (private.can_manage_join), as the terms of
-- 2026-12-03 describe ("オーナー・管理者"). Only the owner appoints / removes them (public.set_member_role).
-- Losing access: set_member_role(..., 'member'), suspend_member (resets to member), remove / leave / account
-- deletion (row deleted); every check reads the current row, so the next DB call is refused.
--
-- This migration changes ONLY:
--   1. private.usage_limit: adds 'team_admins' = 3 (every other limit unchanged).
--   2. public.set_member_role: appointing an admin when the team already has 3 is refused with
--      admin_limit_exceeded (23514). Counted under the existing team-members lock and the teams row lock, so two
--      appointments at the same moment cannot pass 3. Re-appointing someone who already is an admin is a no-op.
--      Everything else in the function is unchanged (owner only, not the owner's row, not a suspended member).
-- No table, column, index, RLS, grant, role or data change. Existing admins (0 in production on 2026-12-04) stay.
-- Rollback: supabase/rollback/20261204000000_co_admin_limit_down.sql
-- =============================================================
begin;

create or replace function private.usage_limit(p_name text)
returns int language sql immutable set search_path = ''
as $$
  select case p_name
    when 'teams_joined'         then 50
    when 'team_members'         then 300
    when 'team_children'        then 500
    when 'guardian_children'    then 20
    when 'team_events'          then 2000
    when 'events_created_24h'   then 100
    when 'invites_created_24h'  then 20
    when 'child_active_invites' then 5
    when 'join_attempts_1h'     then 30
    when 'team_admins'          then 3
  end
$$;

create or replace function public.set_member_role(p_team_id uuid, p_user_id uuid, p_role text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := private.require_auth();
begin
  perform private.xlock('membership:' || p_user_id::text);
  perform private.xlock('team-members:' || p_team_id::text);
  perform 1 from public.teams where id=p_team_id for update;
  if p_role not in ('admin', 'member') then
    raise exception 'invalid_role' using errcode = '22023';
  end if;
  if not exists (select 1 from public.team_members
                 where team_id = p_team_id and user_id = v_uid and role = 'owner') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform private.assert_not_suspended(p_team_id,p_user_id);
  -- Co-admin limit (after both locks, so concurrent appointments are counted one after the other).
  if p_role = 'admin'
     and not exists (select 1 from public.team_members
                     where team_id = p_team_id and user_id = p_user_id and role = 'admin')
     and (select count(*) from public.team_members where team_id = p_team_id and role = 'admin')
         >= private.usage_limit('team_admins') then
    raise exception 'admin_limit_exceeded' using errcode = '23514';
  end if;
  update public.team_members set role = p_role
  where team_id = p_team_id and user_id = p_user_id and role <> 'owner';
  if not found then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;
end;
$$;

commit;
