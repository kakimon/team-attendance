-- Rollback of 20261204000000_co_admin_limit.sql: restores private.usage_limit and public.set_member_role exactly
-- as they were before (20261117200000_usage_limits / 20261118100000_member_suspension). Data is not touched:
-- existing co-admins stay admins (only the limit of 3 stops being checked). To also make every co-admin a plain
-- member, run separately and only with approval:  update public.team_members set role = 'member' where role = 'admin';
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
  update public.team_members set role = p_role
  where team_id = p_team_id and user_id = p_user_id and role <> 'owner';
  if not found then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;
end;
$$;

commit;
