-- =============================================================
-- Rollback of 20261202000000_terms_consent.sql
-- =============================================================
--
-- A. Soft rollback (prefer this first). Turns the gate off and keeps every record:
--   update private.terms_versions set effective_at = effective_at + interval '100 years';
--   -- undo: the same statement with "- interval '100 years'".
-- To cancel an announced (future) version nobody has accepted yet:
--   delete from private.terms_versions where effective_at > now();
--
-- Full rollback (B) removes the objects AND the consent records. Export them first:
--   copy (select * from private.terms_consents) to stdout with csv header;   -- run via psql, keep the file
--
-- B. Restore the previous helper bodies (20261113100000 / 20261118100000) and drop the objects.
--   Then remove the migration from the history (as for 4-A), or the backup / restore tools refuse the database
--   ("structure does not match its migration history (consent)") and `db push` would not re-apply it:
--     supabase migration repair --status reverted 20261202000000 --linked

-- One transaction: all of it or nothing (as the other rollback files).
begin;
alter role authenticator reset pgrst.db_pre_request;
notify pgrst, 'reload config';
drop function if exists app_hooks.consent_pre_request();
drop schema if exists app_hooks;

drop trigger if exists team_members_require_consent on public.team_members;
drop function if exists private.team_members_require_consent();

create or replace function private.session_ok()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select exists (
      select 1 from auth.sessions s
       where s.id = (auth.jwt() ->> 'session_id')::uuid and s.user_id = auth.uid())
     where (auth.jwt() ->> 'session_id') ~ '^[0-9a-fA-F-]{36}$'), false);
$$;

create or replace function private.is_team_member(p_team_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.team_members
    where team_id = p_team_id and user_id = auth.uid() and suspended_at is null
  );
$$;

create or replace function private.is_team_admin(p_team_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.team_members
    where team_id = p_team_id and user_id = auth.uid() and suspended_at is null and role in ('owner', 'admin')
  );
$$;

create or replace function private.is_guardian(p_player_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.player_guardians g
    join public.team_members m on m.team_id = g.team_id and m.user_id = g.user_id and m.suspended_at is null
    where g.player_id = p_player_id and g.user_id = auth.uid()
  );
$$;

drop function if exists public.accept_terms(text);
drop function if exists public.consent_status();
drop function if exists private.consent_ok();
drop function if exists private.current_terms_version();
drop table if exists private.terms_consents;
drop function if exists private.terms_consents_immutable();
drop table if exists private.terms_versions;
commit;
