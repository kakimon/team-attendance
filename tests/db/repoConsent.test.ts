// The app's data layer (app/repo/supabaseRepo.ts) against the consent migration (PGlite).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createSupabaseRepo } from '../../app/repo/supabaseRepo'
import { RepoError } from '../../app/utils/types'
import { pgliteClient } from './pgliteClient'
import { addUser, createDb, type Db } from './setup'

const ROOT = join(import.meta.dirname, '../..')
/** The consent migration: the tests build the database without it (before CONSENT) and apply it themselves. */
const CONSENT = '20261202000000'
const MIGRATION = readFileSync(join(ROOT, 'supabase/migrations/20261202000000_terms_consent.sql'), 'utf8')
const ROLLBACK = readFileSync(join(ROOT, 'supabase/rollback/20261202000000_terms_consent_down.sql'), 'utf8')
const A = '96000000-0000-4000-8000-000000000001'
const repo = (db: Db, uid: string) => createSupabaseRepo(pgliteClient(db, uid), () => uid)

describe('supabaseRepo consent calls', () => {
  it('a database without the feature (today\'s production): nothing to accept', async () => {
    const db = await createDb({ before: CONSENT })
    await addUser(db, A)
    expect(await repo(db, A).consentStatus()).toEqual({ current_version: null, accepted: true, accepted_at: null, previous_version: null })
  })

  it('status, accept, stale version, revision', async () => {
    const db = await createDb({ before: CONSENT })
    await db.exec(MIGRATION)
    await addUser(db, A)
    const r = repo(db, A)
    expect((await r.consentStatus()).current_version).toBeNull()
    await db.query(`insert into private.terms_versions values ('2026-12-10', now() - interval '1 day')`)
    expect(await r.consentStatus()).toMatchObject({ current_version: '2026-12-10', accepted: false, previous_version: null })
    const err = await r.acceptTerms('2026-12-01').catch((e) => e)
    expect(err).toBeInstanceOf(RepoError)
    expect(err.code).toBe('terms_version_mismatch')
    const ok = await r.acceptTerms('2026-12-10')
    expect(ok.accepted).toBe(true)
    expect(typeof ok.accepted_at).toBe('string')
    await db.query(`insert into private.terms_versions values ('2027-03-01', now())`)
    expect(await r.consentStatus()).toMatchObject({ current_version: '2027-03-01', accepted: false, previous_version: '2026-12-10' })
    const team = await r.createTeam('新しいチーム', 'a').catch((e) => e)
    expect(team.code).toBe('terms_not_accepted')
    await r.acceptTerms('2027-03-01')
    expect((await r.createTeam('新しいチーム', 'a')).name).toBe('新しいチーム')
    expect((await r.myTeams()).length).toBe(1)
  })
})
