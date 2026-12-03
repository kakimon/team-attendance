// Terms consent (supabase/migrations/20261202000000_terms_consent.sql) and its rollback (PGlite):
// dormant until a version is published, gating, accept, data preservation, exits, the API entrance, rollback.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { addUser, asUser, createDb, type Db, joinTeamAs } from './setup'

const ROOT = join(import.meta.dirname, '../..')
/** The consent migration: the tests build the database without it (before CONSENT) and apply it themselves. */
const CONSENT = '20261202000000'
const MIGRATION = readFileSync(join(ROOT, 'supabase/migrations/20261202000000_terms_consent.sql'), 'utf8')
const ROLLBACK = readFileSync(join(ROOT, 'supabase/rollback/20261202000000_terms_consent_down.sql'), 'utf8')

const U = (n: number) => `95000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const O = U(1), P = U(2), N = U(3)          // owner, member, newcomer
const TABLES = ['teams', 'team_members', 'players', 'player_guardians', 'events', 'attendance', 'guardian_invitations', 'team_owner_transfers']
const q = (db: Db, u: string | null, sql: string, p: unknown[] = []) => asUser(db, u, async () => (await db.query<any>(sql, p)).rows)
async function svc(db: Db, sql: string, p: unknown[] = []) {
  await db.exec('set role service_role')
  try { return (await db.query<any>(sql, p)).rows } finally { await db.exec('reset role') }
}
const status = async (db: Db, u: string) => (await q(db, u, 'select public.consent_status() s'))[0].s
const accept = (db: Db, u: string, v: string) => q(db, u, 'select public.accept_terms($1) s', [v])
const publish = (db: Db, v: string, at = "now() - interval '1 minute'") =>
  db.query(`insert into private.terms_versions (version, effective_at) values ($1, ${at})`, [v])
const visible = async (db: Db, u: string) => {
  const out: Record<string, number> = {}
  for (const tb of TABLES) out[tb] = (await q(db, u, `select count(*)::int n from public.${tb}`))[0].n
  return out
}
const helperDefs = async (db: Db) => (await db.query<{ d: string }>(`select string_agg(pg_get_functiondef(p.oid), E'\\n' order by p.proname) d
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private' and p.proname in ('session_ok', 'is_team_member', 'is_team_admin', 'is_guardian')`)).rows[0]!.d

async function scenario() {
  const db = await createDb({ before: CONSENT })
  for (const u of [O, P, N]) await addUser(db, u)
  const [t] = await q(db, O, `select id, share_token from public.create_team('チーム', '代表')`)
  await joinTeamAs(db, P, t.share_token, 'm')
  const [{ id: ev }] = await q(db, O, `select public.create_event($1, '練習', now() + interval '1 day') as id`, [t.id])
  const kid = (await q(db, P, `select public.register_player($1, 'こども', null, true) as r`, [t.id]))[0].r.player_id
  await q(db, P, `select public.set_attendance($1, $2, 'attend')`, [ev, kid])
  await q(db, P, `select public.create_guardian_invitation($1)`, [kid])
  await q(db, O, `select public.request_owner_transfer($1, $2)`, [t.id, P])
  await db.exec(MIGRATION)
  return { db, t, ev, kid }
}

describe('dormant until a version is published', () => {
  it('applying the migration changes nothing: reads, writes and joins work; status says no consent needed', async () => {
    const s = await scenario()
    expect(Object.values(await visible(s.db, P)).every((n) => n > 0)).toBe(true)
    await q(s.db, P, `select public.set_attendance($1, $2, 'absent')`, [s.ev, s.kid])
    await joinTeamAs(s.db, N, s.t.share_token, 'n')
    expect(await status(s.db, P)).toEqual({ current_version: null, accepted: true, accepted_at: null, previous_version: null })
    await expect(accept(s.db, P, '2026-12-xx')).rejects.toThrow(/terms_version_mismatch/)
  })

  it('a future version does not apply until its date', async () => {
    const s = await scenario()
    await publish(s.db, 'v1', "now() + interval '1 day'")
    expect((await status(s.db, P)).current_version).toBeNull()
    expect((await visible(s.db, P)).players).toBe(1)
  })
})

describe('once a version is in force, nothing of a team is reachable before consent', () => {
  it('existing member: 0 rows in all 8 tables, data RPCs refused', async () => {
    const s = await scenario()
    await publish(s.db, 'v1')
    expect(await status(s.db, P)).toMatchObject({ current_version: 'v1', accepted: false })
    expect(Object.values(await visible(s.db, P)).every((n) => n === 0)).toBe(true)
    await expect(q(s.db, P, `select public.set_attendance($1, $2, 'absent')`, [s.ev, s.kid])).rejects.toThrow()
    await expect(q(s.db, P, 'select public.event_attendance_summary($1)', [s.ev])).rejects.toThrow()
    await expect(q(s.db, O, `select public.create_event($1, 'x', now() + interval '2 day')`, [s.t.id])).rejects.toThrow()
  })

  it('new user: cannot create a team or join by link until they accept', async () => {
    const s = await scenario()
    await publish(s.db, 'v1')
    await expect(q(s.db, N, `select public.create_team('新', 'n')`)).rejects.toThrow(/terms_not_accepted/)
    await accept(s.db, O, 'v1')                                   // the owner reads the link
    await expect(joinTeamAs(s.db, N, s.t.share_token, 'n')).rejects.toThrow(/terms_not_accepted/)
    await accept(s.db, N, 'v1')
    await joinTeamAs(s.db, N, s.t.share_token, 'n')
    expect((await visible(s.db, N)).teams).toBe(1)
  })

  it('accepting restores everything; only the current version is accepted; repeat keeps the first time', async () => {
    const s = await scenario()
    await publish(s.db, 'v1')
    await expect(accept(s.db, P, 'v0')).rejects.toThrow(/terms_version_mismatch/)
    await expect(accept(s.db, P, null as unknown as string)).rejects.toThrow(/terms_version_mismatch/)
    const first = (await accept(s.db, P, 'v1'))[0].s
    expect(first).toMatchObject({ current_version: 'v1', accepted: true })
    expect(Object.values(await visible(s.db, P)).every((n) => n > 0)).toBe(true)
    const again = (await accept(s.db, P, 'v1'))[0].s
    expect(again.accepted_at).toBe(first.accepted_at)
  })
})

describe('existing data is never lost by switching the gate on, refusing, accepting or rolling back', () => {
  const counts = async (db: Db) => {
    const out: Record<string, number> = {}
    for (const tb of TABLES) out[tb] = (await db.query<any>(`select count(*)::int n from public.${tb}`)).rows[0].n
    return out
  }
  it('row counts (as the database owner) stay identical at every step; members see the same rows again after consent', async () => {
    const s = await scenario()
    const base = await counts(s.db)
    const seenBefore = await visible(s.db, P)
    await publish(s.db, 'v1')
    expect(await counts(s.db)).toEqual(base)                       // activation
    expect((await visible(s.db, P)).teams).toBe(0)
    await expect(q(s.db, P, `select public.set_attendance($1, $2, 'absent')`, [s.ev, s.kid])).rejects.toThrow()
    expect(await counts(s.db)).toEqual(base)                       // refused writes change nothing
    await accept(s.db, P, 'v1')
    expect(await visible(s.db, P)).toEqual(seenBefore)             // the same rows come back
    await s.db.query(`update private.terms_versions set effective_at = effective_at + interval '100 years'`)
    expect(await counts(s.db)).toEqual(base)                       // soft rollback
    await s.db.exec(ROLLBACK)
    expect(await counts(s.db)).toEqual(base)                       // full rollback
    expect(await visible(s.db, P)).toEqual(seenBefore)             // and still the same rows
  })
})

describe('a user who does not agree can still leave', () => {
  it('deletion preview, owner hand-over and the purge work without consent', async () => {
    // Through the API only the allow-list is reachable before consent (see 'API entrance' below):
    // the way out is account deletion; leaving one team or deleting a team needs consent first.
    const s = await scenario()
    await publish(s.db, 'v1')
    const pv = (await q(s.db, P, 'select public.account_deletion_preview() r'))[0].r
    expect(pv.children_to_delete).toHaveLength(1)
    await q(s.db, P, 'select public.respond_owner_transfer($1, false)', [s.t.id])
    expect((await svc(s.db, 'select public.purge_account_data($1, $2) r', [P, P]))[0].r.status).toBeTruthy()
  })

  it('account deletion (Edge Function steps) works without consent and removes the consent rows', async () => {
    const s = await scenario()
    await publish(s.db, 'v1')
    await accept(s.db, N, 'v1')
    expect((await svc(s.db, 'select public.purge_account_data($1, $2) r', [P, P]))[0].r.status).toBeTruthy()
    await s.db.query('delete from auth.users where id = $1', [N])
    expect((await s.db.query<any>('select count(*)::int n from private.terms_consents')).rows[0].n).toBe(0)
  })
})

describe('API entrance: every RPC except the allow-list is refused before consent', () => {
  /** What PostgREST does for each request: run the pre-request function as the caller, with the path set. */
  const pre = (db: Db, u: string, path: string) => asUser(db, u, async () => {
    await db.query(`select set_config('request.path', $1, false)`, [path])
    try { await db.query('select app_hooks.consent_pre_request()') } finally { await db.query(`select set_config('request.path', '', false)`) }
  })
  it('refuses RPCs that check membership on their own (join link, member management, ...); allows the exits', async () => {
    const s = await scenario()
    await publish(s.db, 'v1')
    for (const fn of ['get_join_link', 'rotate_join_token', 'set_join_open', 'blocked_members', 'remove_member', 'suspend_member',
      'set_member_role', 'register_self', 'accept_guardian_invitation', 'preview_join', 'resolve_legacy_team', 'leave_team', 'delete_team', 'a_future_rpc'])
      await expect(pre(s.db, O, `/rpc/${fn}`), fn).rejects.toThrow(/terms_not_accepted/)
    for (const fn of ['consent_status', 'accept_terms', 'account_deletion_preview', 'my_owner_transfers', 'request_owner_transfer',
      'cancel_owner_transfer', 'respond_owner_transfer', 'service_stats'])
      await pre(s.db, O, `/rpc/${fn}`)
    await pre(s.db, O, '/teams')                                     // table reads pass (RLS returns nothing)
    await accept(s.db, O, 'v1')
    await pre(s.db, O, '/rpc/get_join_link')                         // after consent: everything as before
  })
  it('does nothing while dormant, for logged-out visitors, or after soft rollback', async () => {
    const s = await scenario()
    await pre(s.db, O, '/rpc/get_join_link')
    await publish(s.db, 'v1')
    await asUser(s.db, null, async () => {
      await s.db.query(`select set_config('request.path', '/rpc/service_stats', false)`)
      await s.db.query('select app_hooks.consent_pre_request()')
    })
    // The Edge Function's account deletion: service_role through the same API entrance.
    await s.db.exec('set role service_role')
    try {
      await s.db.query(`select set_config('request.path', '/rpc/purge_account_data', false)`)
      await s.db.query('select app_hooks.consent_pre_request()')
    } finally { await s.db.exec('reset role') }
    await s.db.query(`update private.terms_versions set effective_at = effective_at + interval '100 years'`)
    await pre(s.db, O, '/rpc/get_join_link')
  })
  it('is registered for the API login role', async () => {
    const s = await scenario()
    const cfg = (await s.db.query<any>(`select rolconfig from pg_roles where rolname = 'authenticator'`)).rows[0].rolconfig
    expect(cfg).toContain('pgrst.db_pre_request=app_hooks.consent_pre_request')
    await s.db.exec(ROLLBACK)
    expect((await s.db.query<any>(`select rolconfig from pg_roles where rolname = 'authenticator'`)).rows[0].rolconfig ?? []).not.toContain('pgrst.db_pre_request=app_hooks.consent_pre_request')
  })
})

describe('the record cannot be changed by the user', () => {
  it('no direct access to either table for anon / authenticated; no way to set the time', async () => {
    const s = await scenario()
    await publish(s.db, 'v1')
    for (const sql of [
      'select * from private.terms_consents',
      `insert into private.terms_consents (user_id, terms_version, accepted_at) values ('${P}', 'v1', '2000-01-01')`,
      `update private.terms_consents set accepted_at = '2000-01-01'`,
      'delete from private.terms_consents',
      `insert into private.terms_versions (version, effective_at) values ('v9', now())`,
      'select private.consent_ok()',
    ]) await expect(q(s.db, P, sql), sql).rejects.toThrow(/permission denied/)
    await expect(q(s.db, null, 'select public.consent_status()')).rejects.toThrow()
    await expect(q(s.db, null, `select public.accept_terms('v1')`)).rejects.toThrow()
  })

  it('rows are immutable even for definer code; logged-out tokens cannot accept', async () => {
    const s = await scenario()
    await publish(s.db, 'v1')
    await accept(s.db, P, 'v1')
    await expect(s.db.query(`update private.terms_consents set accepted_at = '2000-01-01'`)).rejects.toThrow(/terms_consent_immutable/)
    await s.db.query('delete from auth.sessions where id = $1', [N])
    await expect(accept(s.db, N, 'v1')).rejects.toThrow(/session_expired/)
  })
})

describe('re-consent when the terms change', () => {
  it('a new version asks again; history keeps both', async () => {
    const s = await scenario()
    await publish(s.db, 'v1', "now() - interval '2 day'")
    await accept(s.db, P, 'v1')
    await publish(s.db, 'v2')
    expect(await status(s.db, P)).toMatchObject({ current_version: 'v2', accepted: false, previous_version: 'v1' })
    expect(await status(s.db, N)).toMatchObject({ current_version: 'v2', accepted: false, previous_version: null })
    expect((await visible(s.db, P)).teams).toBe(0)
    await accept(s.db, P, 'v2')
    expect((await visible(s.db, P)).teams).toBe(1)
    const rows = (await s.db.query<any>('select terms_version v from private.terms_consents where user_id = $1 order by 1', [P])).rows
    expect(rows.map((r: any) => r.v)).toEqual(['v1', 'v2'])
  })
})

describe('rollback', () => {
  it('soft: shifting versions away switches the gate off and keeps the records', async () => {
    const s = await scenario()
    await publish(s.db, 'v1')
    await accept(s.db, O, 'v1')
    await s.db.query(`update private.terms_versions set effective_at = effective_at + interval '100 years'`)
    expect((await visible(s.db, P)).teams).toBe(1)
    expect((await s.db.query<any>('select count(*)::int n from private.terms_consents')).rows[0].n).toBe(1)
  })

  it('full: helpers are byte-identical to before and the new objects are gone', async () => {
    const before = await createDb({ before: CONSENT })
    const s = await scenario()
    await publish(s.db, 'v1')
    await accept(s.db, P, 'v1')
    await s.db.exec(ROLLBACK)
    expect(await helperDefs(s.db)).toBe(await helperDefs(before))
    const left = (await s.db.query<any>(`select count(*)::int n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where p.proname in ('consent_status', 'accept_terms', 'consent_ok', 'current_terms_version', 'team_members_require_consent', 'terms_consents_immutable', 'consent_pre_request')`)).rows[0].n
    expect(left).toBe(0)
    expect((await s.db.query<any>(`select to_regclass('private.terms_consents') a, to_regclass('private.terms_versions') b`)).rows[0]).toEqual({ a: null, b: null })
    expect((await s.db.query<any>(`select count(*)::int n from pg_namespace where nspname = 'app_hooks'`)).rows[0].n).toBe(0)
    expect(Object.values(await visible(s.db, P)).every((n) => n > 0)).toBe(true)
    await s.db.exec(MIGRATION)                                            // re-applies cleanly
  })
})
