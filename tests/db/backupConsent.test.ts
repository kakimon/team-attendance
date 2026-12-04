// Backup / method-A restore / compare on the CONSENT state (19 migrations + 20261202000000_terms_consent, PGlite).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { addUser, asUser, createDb, type Db, joinTeamAs, migrationFiles } from './setup'
// @ts-expect-error plain ESM script without type declarations
import { acceptedStates, buildRestoreSql, checkBackup, isAcceptedState, migrationLists, parseBackup } from '../../scripts/ops/build-restore-sql.mjs'
// @ts-expect-error plain ESM script without type declarations
import { compareBackups } from '../../scripts/ops/compare-backups.mjs'

const ROOT = join(import.meta.dirname, '../..')
const ops = (f: string) => readFileSync(join(ROOT, 'scripts/ops', f), 'utf8')
const CONSENT_ID = '20261202000000'
const CO_ADMIN_ID = '20261204000000'   // function-only migration after the consent migration (co-admin limit)
const CO_ADMIN = readFileSync(join(ROOT, 'supabase/migrations/20261204000000_co_admin_limit.sql'), 'utf8')
const CO_ADMIN_DOWN = readFileSync(join(ROOT, 'supabase/rollback/20261204000000_co_admin_limit_down.sql'), 'utf8')
const MIGRATION = readFileSync(join(ROOT, 'supabase/migrations/20261202000000_terms_consent.sql'), 'utf8')
const ROLLBACK = readFileSync(join(ROOT, 'supabase/rollback/20261202000000_terms_consent_down.sql'), 'utf8')
const TEMPLATE = ops('restore_app_data.template.sql')

const U = (n: number) => `96000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [OW, ME, GO, XD] = [1, 2, 3, 4].map(U)   // owner, member, a user who will delete the account, a user in deletion
const q1 = async <T = any>(db: Db, sql: string, p: unknown[] = []) => (await db.query<T>(sql, p)).rows[0] as T
const as = (db: Db, u: string, sql: string, p: unknown[] = []) => asUser(db, u, async () => (await db.query<any>(sql, p)).rows[0]?.r)
const errOf = (p: Promise<unknown>) => p.then(() => null, (e: Error) => e.message)

/** The latest schema (19 migrations) with the history table PGlite lacks, plus fictional data. */
async function latestDb() {
  const db = await createDb({ before: CONSENT_ID })
  await db.exec(`create schema supabase_migrations; create table supabase_migrations.schema_migrations (version text primary key, name text)`)
  for (const f of migrationFiles().filter((f) => f < CONSENT_ID)) await db.query(`insert into supabase_migrations.schema_migrations values ($1, $2)`, [f.slice(0, 14), f.slice(15, -4)])
  for (const u of [OW, ME, GO, XD]) await addUser(db, u)
  const t = (await asUser(db, OW, () => db.query<any>(`select id, share_token from public.create_team('同意クラブ', '代表')`))).rows[0]
  await joinTeamAs(db, ME, t.share_token, 'メンバー')
  await as(db, OW, `select public.create_event($1, '練習', '2030-05-01T09:00:00Z', null, null) as r`, [t.id])
  const kid = await as(db, ME, `select public.register_player($1, 'こども', null, true) as r`, [t.id])
  const ev = (await q1(db, `select id from public.events`)).id
  await as(db, ME, `select public.set_attendance($1, $2, 'attend', null) as r`, [ev, kid.player_id])
  await db.query(`insert into private.account_deletions (user_id, attempts) values ($1, 1)`, [XD])
  return { db, T: t.id as string }
}
/** Apply the consent migration and record it, as `supabase db push` would. */
async function toConsent(db: Db) {
  await db.exec(MIGRATION)
  await db.query(`insert into supabase_migrations.schema_migrations values ($1, 'terms_consent')`, [CONSENT_ID])
}
const backupOf = async (db: Db, file: string) => parseBackup((await q1<{ backup: any }>(db, ops(file))).backup)
const sqlFor = (b: unknown, mode: 'plan' | 'commit', expect: number | null = null, scope = 'missing-teams') =>
  buildRestoreSql(TEMPLATE, b, { mode, scope, expectMissingTeams: expect })
const plan = async (db: Db, b: unknown) => (await errOf(db.exec(sqlFor(b, 'plan')))) ?? 'NO ERROR'
const commit = (db: Db, b: unknown, n: number) => db.exec(sqlFor(b, 'commit', n))
async function loseEverything(db: Db) {
  await db.exec(`delete from public.teams; delete from private.account_deletions`)
}
async function fingerprint(db: Db) {
  const t: [string, string][] = [['public.teams', 'id'], ['public.team_members', 'team_id, user_id'], ['public.players', 'id'],
    ['public.player_guardians', 'player_id, user_id'], ['public.events', 'id'], ['public.attendance', 'event_id, player_id'],
    ['public.guardian_invitations', 'id'], ['public.team_owner_transfers', 'team_id'], ['private.account_deletions', 'user_id'],
    ['private.team_join_tokens', 'team_id'], ['private.team_member_blocks', 'team_id, user_id'],
    ['private.terms_versions', 'version'], ['private.terms_consents', 'user_id, terms_version']]
  const out: Record<string, string> = {}
  for (const [tbl, pk] of t) {
    if (!(await q1<{ x: boolean }>(db, `select to_regclass($1) is not null x`, [tbl])).x) continue
    out[tbl] = (await q1<{ h: string }>(db, `select count(*) || ':' || md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by ${pk.split(',').map((c) => `x.${c.trim()}::text`).join(', ')}), '')) h from ${tbl} x`)).h
  }
  return out
}
const visibleTeams = async (db: Db, u: string) => (await asUser(db, u, () => db.query<{ n: number }>(`select count(*)::int n from public.teams`))).rows[0]!.n

describe('known states: consent = latest + 20261202000000', () => {
  it('the template knows the consent migration after the full latest list; take-backup accepts exactly 20', () => {
    const lists = migrationLists(TEMPLATE)
    expect(lists.consent).toEqual([CONSENT_ID])
    expect(lists.consentFunctionOnly).toEqual([CO_ADMIN_ID])
    expect(lists.latest).toEqual(migrationFiles().map((f) => f.slice(0, 14)).filter((v) => v !== CONSENT_ID && v !== CO_ADMIN_ID))
    expect(acceptedStates(lists, 'consent')).toEqual([[...lists.latest, CONSENT_ID], [...lists.latest, CONSENT_ID, CO_ADMIN_ID]])
    expect(isAcceptedState(lists, 'consent', [...lists.latest, CONSENT_ID])).toBe(true)
    expect(isAcceptedState(lists, 'consent', lists.latest)).toBe(false)                      // 19 is latest, not consent
    expect(isAcceptedState(lists, 'latest', [...lists.latest, CONSENT_ID])).toBe(false)      // 20 is not latest
    expect(isAcceptedState(lists, 'consent', [...lists.latest.slice(0, -1), CONSENT_ID])).toBe(false)   // a gap
    expect(ops('take-backup.mjs')).toContain(`consent: 'backup_tables_consent.sql'`)
  })
})

describe('backup on the consent state', () => {
  it('backup_tables_consent.sql: 13 tables, kind consent, 20 migrations; the latest backup file is refused there', async () => {
    const { db } = await latestDb()
    await toConsent(db)
    await db.query(`insert into private.terms_versions (version, effective_at) values ('2030-01-01', now() - interval '1 minute')`)
    await as(db, OW, `select public.accept_terms('2030-01-01') as r`)
    const b = await backupOf(db, 'backup_tables_consent.sql')
    expect(checkBackup(b).counts).toMatchObject({ terms_versions: 1, terms_consents: 1, teams: 1, team_members: 2 })
    expect(b.migrations.at(-1)).toBe(CONSENT_ID)
    // the old file still runs but its result is not a known latest state: take-backup / restore refuse it
    const old = await backupOf(db, 'backup_tables_latest.sql')
    expect(isAcceptedState(migrationLists(TEMPLATE), 'latest', old.migrations)).toBe(false)
    expect(await plan(db, old)).toMatch(/migration list does not match its kind \(latest\)/)
  })
})

describe('method A restore on the consent state', () => {
  it('data loss with consent in force: plan changes nothing; commit restores every row, consents included, and access comes back', async () => {
    const { db } = await latestDb()
    await toConsent(db)
    await db.query(`insert into private.terms_versions (version, effective_at) values ('2030-01-01', now() - interval '1 minute')`)
    await as(db, OW, `select public.accept_terms('2030-01-01') as r`)
    await as(db, ME, `select public.accept_terms('2030-01-01') as r`)
    const b = await backupOf(db, 'backup_tables_consent.sql')
    const before = await fingerprint(db)
    await loseEverything(db)
    await db.exec(`delete from private.terms_consents; delete from private.terms_versions`)
    const lost = await fingerprint(db)
    const report = await plan(db, b)
    expect(report).toMatch(/^RESTORE_PLAN/)
    expect(report).toMatch(/target: consent \(20 migrations\) \| backup: consent \(20 migrations\)/)
    expect(report).toMatch(/terms_versions: backup 1 \| present 0 \(differs 0\) \| restore 1 \| left out 0/)
    expect(report).toMatch(/terms_consents: backup 2 \| present 0 \(differs 0\) \| restore 2 \| left out 0/)
    expect(report).toMatch(/post-checks: ok/)
    expect(report).not.toContain(OW)
    expect(await fingerprint(db)).toEqual(lost)
    await commit(db, b, 1)
    expect(await fingerprint(db)).toEqual(before)
    expect(await visibleTeams(db, OW)).toBe(1)                // consent restored: the owner sees the team again
    expect(await visibleTeams(db, ME)).toBe(1)
  })

  it('a deleted account\'s consent is left out (never revived, no abort); a postponed version (rollback A) is counted, not changed', async () => {
    const { db } = await latestDb()
    await toConsent(db)
    await db.query(`insert into private.terms_versions (version, effective_at) values ('2030-01-01', now() - interval '1 minute')`)
    for (const u of [OW, ME, GO]) await as(db, u, `select public.accept_terms('2030-01-01') as r`)
    const b = await backupOf(db, 'backup_tables_consent.sql')
    await db.query(`delete from auth.users where id = $1`, [GO])                       // account deleted after the backup
    await db.exec(`update private.terms_versions set effective_at = effective_at + interval '100 years'`)   // rollback A
    await loseEverything(db)
    await db.exec(`delete from private.terms_consents`)
    const report = await plan(db, b)
    expect(report).toMatch(/terms_versions: backup 1 \| present 1 \(differs 1\) \| restore 0 \| left out 0/)
    expect(report).toMatch(/terms_consents: backup 3 \| present 0 \(differs 0\) \| restore 2 \| left out 1/)
    await commit(db, b, 1)
    expect((await q1(db, `select count(*)::int n from private.terms_consents where user_id = $1`, [GO])).n).toBe(0)
    expect((await q1(db, `select effective_at > now() + interval '50 years' x from private.terms_versions`)).x).toBe(true)   // still postponed
  })

  it('a latest (19) backup restores into the consent state; the consent tables are left as they are', async () => {
    const { db } = await latestDb()
    const b19 = await backupOf(db, 'backup_tables_latest.sql')
    await toConsent(db)
    const before = await fingerprint(db)
    await loseEverything(db)
    const report = await plan(db, b19)
    expect(report).toMatch(/target: consent \(20 migrations\) \| backup: latest \(19 migrations\)/)
    expect(report).toMatch(/post-checks: ok/)
    await commit(db, b19, 1)
    expect(await fingerprint(db)).toEqual(before)
  })

  it('refuses: a consent backup into the latest state; a recorded consent migration without its tables', async () => {
    const { db } = await latestDb()
    await toConsent(db)
    const b = await backupOf(db, 'backup_tables_consent.sql')
    const { db: old } = await latestDb()
    expect(await plan(old, b)).toMatch(/backup was taken on a later schema \(20 migrations\) than this database \(19\)/)
    await old.query(`insert into supabase_migrations.schema_migrations values ($1, 'terms_consent')`, [CONSENT_ID])
    expect(await plan(old, b)).toMatch(/structure does not match its migration history \(consent\)/)
  })

  it('after the full rollback (B) and `migration repair --status reverted`, the latest tools work again', async () => {
    const { db } = await latestDb()
    await toConsent(db)
    await db.exec(ROLLBACK)
    expect(await plan(db, await backupOf(db, 'backup_tables_latest.sql'))).toMatch(/structure does not match its migration history \(consent\)/)
    await db.query(`delete from supabase_migrations.schema_migrations where version = $1`, [CONSENT_ID])   // = migration repair --status reverted
    const b = await backupOf(db, 'backup_tables_latest.sql')
    expect(await plan(db, b)).toMatch(/^RESTORE_PLAN[\s\S]*post-checks: ok/)
  })
})

describe('compare-backups around the consent migration', () => {
  it('latest 19 -> consent 20 (dormant): SAME; the 11 tables unchanged and the consent tables empty', async () => {
    const { db } = await latestDb()
    const before = await backupOf(db, 'backup_tables_latest.sql')
    await toConsent(db)
    const after = await backupOf(db, 'backup_tables_consent.sql')
    const r = compareBackups(before, after)
    expect(r.errors).toEqual([])
    expect(r.same).toBe(true)
    expect(r.lines.join('\n')).toMatch(/19 -> 20 \(latest -> consent; function-only: none; consent: 20261202000000\)/)
    expect(r.lines.join('\n')).toMatch(/initial terms_versions: 0 row\(s\)/)
    // a version row, or a changed app row, is a difference
    await db.query(`insert into private.terms_versions (version, effective_at) values ('2030-01-01', now() + interval '1 day')`)
    expect(compareBackups(before, await backupOf(db, 'backup_tables_consent.sql')).same).toBe(false)
  })

  it('consent -> consent compares the consent tables too; consent -> latest is refused', async () => {
    const { db } = await latestDb()
    await toConsent(db)
    await db.query(`insert into private.terms_versions (version, effective_at) values ('2030-01-01', now() - interval '1 minute')`)
    const a = await backupOf(db, 'backup_tables_consent.sql')
    expect(compareBackups(a, a).same).toBe(true)
    await as(db, OW, `select public.accept_terms('2030-01-01') as r`)
    const b = await backupOf(db, 'backup_tables_consent.sql')
    const r = compareBackups(a, b)
    expect(r.same).toBe(false)
    expect(r.lines.join('\n')).toMatch(/terms_consents\s+rows 0 -> 1 \| added 1/)
    const latest = await backupOf(db, 'backup_tables_latest.sql')
    expect(compareBackups(a, { ...latest, migrations: migrationLists(TEMPLATE).latest }).errors.join()).toMatch(/after must be a consent backup/)
  })
})

describe('consent 21 = consent 20 + 20261204000000_co_admin_limit (function-only)', () => {
  const toCoAdmin = async (db: Db) => {
    await db.exec(CO_ADMIN)
    await db.query(`insert into supabase_migrations.schema_migrations values ($1, 'co_admin_limit')`, [CO_ADMIN_ID])
  }
  it('known states: 21 is a consent state; the co-admin migration without the consent one, or as latest, is not', () => {
    const lists = migrationLists(TEMPLATE)
    expect(isAcceptedState(lists, 'consent', [...lists.latest, CONSENT_ID, CO_ADMIN_ID])).toBe(true)
    expect(isAcceptedState(lists, 'consent', [...lists.latest, CO_ADMIN_ID])).toBe(false)
    expect(isAcceptedState(lists, 'consent', [...lists.latest, CO_ADMIN_ID, CONSENT_ID])).toBe(false)   // wrong order
    expect(isAcceptedState(lists, 'latest', [...lists.latest, CO_ADMIN_ID])).toBe(false)
  })

  it('backup before (20) and after (21) the migration: compare says SAME, function-only 20261204000000', async () => {
    const { db } = await latestDb()
    await toConsent(db)
    await db.query(`insert into private.terms_versions (version, effective_at) values ('2030-01-01', now() - interval '1 minute')`)
    await as(db, OW, `select public.accept_terms('2030-01-01') as r`)
    const before = await backupOf(db, 'backup_tables_consent.sql')
    await toCoAdmin(db)
    const after = await backupOf(db, 'backup_tables_consent.sql')
    expect(after.migrations.at(-1)).toBe(CO_ADMIN_ID)
    expect(isAcceptedState(migrationLists(TEMPLATE), 'consent', after.migrations)).toBe(true)
    const r = compareBackups(before, after)
    expect(r.errors).toEqual([])
    expect(r.same).toBe(true)
    expect(r.lines.join('\n')).toMatch(/20 -> 21 \(consent -> consent; function-only: 20261204000000\)/)
    expect(compareBackups(after, before).errors.length).toBeGreaterThan(0)                // never backwards
  })

  it('restore: a 20 or 21 backup into the 21 database works; a 21 backup into a 20 database is refused', async () => {
    const { db } = await latestDb()
    await toConsent(db)
    const b20 = await backupOf(db, 'backup_tables_consent.sql')
    await toCoAdmin(db)
    const b21 = await backupOf(db, 'backup_tables_consent.sql')
    const before = await fingerprint(db)
    await loseEverything(db)
    expect(await plan(db, b20)).toMatch(/target: consent \(21 migrations\) \| backup: consent \(20 migrations\)[\s\S]*post-checks: ok/)
    expect(await plan(db, b21)).toMatch(/target: consent \(21 migrations\) \| backup: consent \(21 migrations\)[\s\S]*post-checks: ok/)
    await commit(db, b21, 1)
    expect(await fingerprint(db)).toEqual(before)
    const { db: old } = await latestDb()
    await toConsent(old)
    expect(await plan(old, b21)).toMatch(/backup was taken on a later schema \(21 migrations\) than this database \(20\)/)
  })

  it('refuses a history that does not match the functions: recorded without the change, or the change without the record', async () => {
    const { db } = await latestDb()
    await toConsent(db)
    const b = await backupOf(db, 'backup_tables_consent.sql')
    await db.query(`insert into supabase_migrations.schema_migrations values ($1, 'co_admin_limit')`, [CO_ADMIN_ID])
    expect(await plan(db, b)).toMatch(/structure does not match its migration history \(consent\)/)
    await db.exec(CO_ADMIN)
    expect(await plan(db, b)).toMatch(/^RESTORE_PLAN[\s\S]*post-checks: ok/)
    await db.exec(CO_ADMIN_DOWN)                                                             // rolled back but still recorded
    expect(await plan(db, b)).toMatch(/structure does not match its migration history \(consent\)/)
    await db.query(`delete from supabase_migrations.schema_migrations where version = $1`, [CO_ADMIN_ID])  // = migration repair --status reverted
    expect(await plan(db, b)).toMatch(/^RESTORE_PLAN[\s\S]*post-checks: ok/)
  })
})
