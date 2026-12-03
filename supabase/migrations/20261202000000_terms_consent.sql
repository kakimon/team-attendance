-- =============================================================
-- Terms consent: a version table, a consent log, two RPCs and server-side gating.
-- Rollback: supabase/rollback/20261202000000_terms_consent_down.sql
-- Backup / restore after this migration: scripts/ops/take-backup.mjs --kind consent
--   (backup_tables_consent.sql; restore_app_data.template.sql knows this state as c_consent).
-- =============================================================
--
-- Dormant until a version row exists: applying this changes nothing for users. The gate turns
-- on only when the operator inserts the first row into private.terms_versions (release step).
--
-- Gating (only while a current version exists and the user has not accepted it):
--   * reads : private.session_ok()  -> every SELECT policy (8 tables) returns no rows
--   * RPCs  : private.is_team_member / is_team_admin / is_guardian -> false
--   * joins : trigger on public.team_members -> a user cannot add their own membership
--             (create_team, join_by_token, family invite accept, ...)
--   * API   : app_hooks.consent_pre_request (section 5) refuses every other RPC.
-- Not gated (a user who does not agree must still be able to leave): consent_status,
-- accept_terms, account_deletion_preview, purge_account_data (Edge Function, service_role),
-- owner transfers, my_owner_transfers, service_stats, health_check. Leaving or deleting a team
-- needs consent; deleting the account does not.

-- 1. Tables ------------------------------------------------------------------------------

-- Versions of the terms/privacy-policy set. The current version is the latest row whose
-- effective_at has passed. A future row = an announced revision (takes effect by itself).
create table private.terms_versions (
  version      text primary key check (char_length(version) between 1 and 32),
  effective_at timestamptz not null unique,
  created_at   timestamptz not null default now()
);

-- One row per user per accepted version. Written only by public.accept_terms (server time).
-- on delete cascade: the record goes with the account (pending expert question Q-1).
create table private.terms_consents (
  user_id       uuid not null references auth.users(id) on delete cascade,
  terms_version text not null references private.terms_versions(version),
  accepted_at   timestamptz not null default now(),
  primary key (user_id, terms_version)
);

alter table private.terms_versions enable row level security;   -- no policies: no direct access
alter table private.terms_consents enable row level security;
revoke all on private.terms_versions, private.terms_consents from public, anon, authenticated;

-- Records cannot be edited after the fact, even by a definer function added later by mistake.
create function private.terms_consents_immutable()
returns trigger language plpgsql set search_path = ''
as $$
begin
  raise exception 'terms_consent_immutable' using errcode = '42501';
end;
$$;
create trigger terms_consents_no_update before update on private.terms_consents
  for each row execute function private.terms_consents_immutable();

-- 2. Helpers -----------------------------------------------------------------------------

create function private.current_terms_version()
returns text language sql stable security definer set search_path = ''
as $$
  select version from private.terms_versions where effective_at <= now()
   order by effective_at desc limit 1;
$$;

-- true when no version is in force (dormant) or the caller accepted the current one.
create function private.consent_ok()
returns boolean language sql stable security definer set search_path = ''
as $$
  select case when v.version is null then true
              else exists (select 1 from private.terms_consents c
                            where c.user_id = auth.uid() and c.terms_version = v.version) end
    from (select private.current_terms_version() as version) v;
$$;

revoke execute on function private.current_terms_version(), private.consent_ok(),
  private.terms_consents_immutable() from public, anon, authenticated;

-- 3. RPCs for the app --------------------------------------------------------------------

-- { current_version, accepted, accepted_at, previous_version }. current_version null = no consent
-- needed. previous_version = the latest earlier version this user accepted (the screen then says
-- "the terms were revised"); null for a first consent.
create function public.consent_status()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := private.require_auth();
  v_ver text := private.current_terms_version();
  v_at timestamptz;
  v_prev text;
begin
  if v_ver is null then
    return jsonb_build_object('current_version', null, 'accepted', true, 'accepted_at', null, 'previous_version', null);
  end if;
  select accepted_at into v_at from private.terms_consents where user_id = v_uid and terms_version = v_ver;
  select c.terms_version into v_prev from private.terms_consents c
    join private.terms_versions v on v.version = c.terms_version
   where c.user_id = v_uid and c.terms_version <> v_ver
   order by v.effective_at desc limit 1;
  return jsonb_build_object('current_version', v_ver, 'accepted', v_at is not null, 'accepted_at', v_at,
                            'previous_version', v_prev);
end;
$$;

-- Accepts the version shown on screen. A stale screen (older version) is refused so a user
-- never "accepts" text they did not see. Time is the server's; repeated calls keep the first.
create function public.accept_terms(p_version text)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := private.require_auth();
  v_ver text := private.current_terms_version();
begin
  if v_ver is null or p_version is distinct from v_ver then
    raise exception 'terms_version_mismatch' using errcode = '22023';
  end if;
  insert into private.terms_consents (user_id, terms_version) values (v_uid, v_ver)
  on conflict (user_id, terms_version) do nothing;
  return public.consent_status();
end;
$$;

revoke execute on function public.consent_status(), public.accept_terms(text) from public, anon;
grant execute on function public.consent_status(), public.accept_terms(text) to authenticated;

-- 4. Gating ------------------------------------------------------------------------------
-- Same bodies as 20261113100000 / 20261118100000, plus private.consent_ok().

create or replace function private.session_ok()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select exists (
      select 1 from auth.sessions s
       where s.id = (auth.jwt() ->> 'session_id')::uuid and s.user_id = auth.uid())
     where (auth.jwt() ->> 'session_id') ~ '^[0-9a-fA-F-]{36}$'), false)
     and private.consent_ok();
$$;

create or replace function private.is_team_member(p_team_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.team_members
    where team_id = p_team_id and user_id = auth.uid() and suspended_at is null
  ) and private.consent_ok();
$$;

create or replace function private.is_team_admin(p_team_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.team_members
    where team_id = p_team_id and user_id = auth.uid() and suspended_at is null and role in ('owner', 'admin')
  ) and private.consent_ok();
$$;

create or replace function private.is_guardian(p_player_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.player_guardians g
    join public.team_members m on m.team_id = g.team_id and m.user_id = g.user_id and m.suspended_at is null
    where g.player_id = p_player_id and g.user_id = auth.uid()
  ) and private.consent_ok();
$$;

-- A user adds their own membership only after consenting (team creation, join link, family
-- invite, ...). Other rows (service role, maintenance; auth.uid() null or another user) pass.
create function private.team_members_require_consent()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.user_id = auth.uid() and not private.consent_ok() then
    raise exception 'terms_not_accepted' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function private.team_members_require_consent() from public, anon, authenticated;
create trigger team_members_require_consent before insert on public.team_members
  for each row execute function private.team_members_require_consent();

-- 5. API entrance (PostgREST pre-request) ---------------------------------------------------
-- Many RPCs check team_members directly instead of the helpers above (join link management,
-- member management, self registration, family invite acceptance, ...). Rather than editing each,
-- every API call of a logged-in user who has not accepted the current version is refused here,
-- except an explicit allow-list. Deny by default: an RPC added later is covered automatically.
-- Table reads pass (RLS above already returns no rows), so pages never break on a plain read.
-- PostgREST runs it as the caller's role (anon, authenticated, and service_role for the Edge
-- Function's account deletion), so it lives in its own schema that those roles can use but the API
-- does not expose (anon has no access to "private"). Without the service_role grant, deletion fails.
create schema app_hooks;
revoke all on schema app_hooks from public;
grant usage on schema app_hooks to anon, authenticated, service_role;
create function app_hooks.consent_pre_request()
returns void language plpgsql stable security definer set search_path = ''
as $$
declare
  v_path text := coalesce(current_setting('request.path', true), '');
  v_rpc text := substring(v_path from '^/rpc/([A-Za-z0-9_]+)$');
begin
  if auth.uid() is null or v_rpc is null or private.consent_ok() then
    return;
  end if;
  if v_rpc in (
    'consent_status', 'accept_terms',                                -- the consent screen
    'account_deletion_preview',                                      -- account deletion (the purge itself runs as service_role)
    'my_owner_transfers', 'request_owner_transfer', 'cancel_owner_transfer', 'respond_owner_transfer', -- hand-over before deletion
    'service_stats', 'health_check'                                  -- public numbers
  ) then
    return;
  end if;
  raise exception 'terms_not_accepted' using errcode = '42501';
end;
$$;
revoke execute on function app_hooks.consent_pre_request() from public;
grant execute on function app_hooks.consent_pre_request() to anon, authenticated, service_role;

alter role authenticator set pgrst.db_pre_request = 'app_hooks.consent_pre_request';
notify pgrst, 'reload config';
