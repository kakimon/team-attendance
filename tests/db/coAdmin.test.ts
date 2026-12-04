// Co-admins (共同管理者 = team_members.role 'admin'): 20261204000000_co_admin_limit adds a limit of 3 per team to
// public.set_member_role. Everything else is the existing behaviour, checked here end to end:
// who may appoint, what a co-admin may and may not do, how the rights end, owner transfer, owner quota, consent,
// and the migration / rollback. Real parallel appointments: scripts/local-concurrency-co-admin.mjs.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { addUser, applyMigration, asUser, createDb, type Db } from './setup'

const MIG = '20261204000000_co_admin_limit.sql'
const DOWN = readFileSync(join(import.meta.dirname, '../../supabase/rollback/20261204000000_co_admin_limit_down.sql'), 'utf8')
const U = (n: number) => `c0ad0000-0000-4000-8000-${String(n).padStart(12, '0')}`
const O = U(1), A = U(2), B = U(3), C = U(4), D = U(5), E = U(6), X = U(9)
const q = (db: Db, u: string | null, sql: string, p: unknown[] = []) => asUser(db, u, async () => (await db.query<any>(sql, p)).rows)
const rpc = async (db: Db, u: string | null, call: string, p: unknown[] = []) => (await q(db, u, `select to_jsonb(public.${call}) as r`, p))[0].r
const role = async (db: Db, t: string, u: string) =>
  (await db.query<any>('select role from public.team_members where team_id = $1 and user_id = $2', [t, u])).rows[0]?.role ?? null
const admins = async (db: Db, t: string) =>
  Number((await db.query<any>(`select count(*) n from public.team_members where team_id = $1 and role = 'admin'`, [t])).rows[0].n)
const setRole = (db: Db, by: string | null, t: string, u: string, r: string) => rpc(db, by, 'set_member_role($1, $2, $3)', [t, u, r])

async function fixture(opts: { before?: string } = {}) {
  const db = await createDb(opts)
  for (const u of [O, A, B, C, D, E, X]) await addUser(db, u)
  const t = await rpc(db, O, `create_team('チーム', 'オーナー')`)
  const token = (await rpc(db, O, 'get_join_link($1)', [t.id])).token
  for (const [u, n] of [[A, 'A'], [B, 'B'], [C, 'C'], [D, 'D'], [E, 'E']] as const) await rpc(db, u, 'join_by_token($1, $2)', [token, n])
  return { db, t: t.id as string }
}

describe('appointing co-admins (owner only, at most 3)', () => {
  it('the owner appoints up to 3; the 4th is refused until one is removed; re-appointing is a no-op', async () => {
    const { db, t } = await fixture()
    for (const u of [A, B, C]) await setRole(db, O, t, u, 'admin')
    expect(await admins(db, t)).toBe(3)
    await expect(setRole(db, O, t, D, 'admin')).rejects.toThrow(/admin_limit_exceeded/)
    expect(await role(db, t, D)).toBe('member')
    await setRole(db, O, t, A, 'admin')                                                    // already an admin: allowed, no change
    expect(await admins(db, t)).toBe(3)
    await setRole(db, O, t, B, 'member')
    await setRole(db, O, t, D, 'admin')
    expect(await admins(db, t)).toBe(3)
    expect((await db.query<any>(`select count(*) n from public.team_members where team_id = $1 and role = 'owner'`, [t])).rows[0].n).toBe(1)
  })

  it('the limit is per team', async () => {
    const { db, t } = await fixture()
    for (const u of [A, B, C]) await setRole(db, O, t, u, 'admin')
    const t2 = (await rpc(db, D, `create_team('別チーム', 'D')`)).id
    const tok = (await rpc(db, D, 'get_join_link($1)', [t2])).token
    for (const u of [A, B, C, E]) await rpc(db, u, `join_by_token($1, 'x')`, [tok])
    for (const u of [A, B, C]) await setRole(db, D, t2, u, 'admin')
    await expect(setRole(db, D, t2, E, 'admin')).rejects.toThrow(/admin_limit_exceeded/)
  })

  it('only the owner can appoint or remove; never the owner row, an outsider or a stopped member', async () => {
    const { db, t } = await fixture()
    await setRole(db, O, t, A, 'admin')
    for (const by of [A, D, X]) {
      await expect(setRole(db, by, t, E, 'admin')).rejects.toThrow(/forbidden/)
      await expect(setRole(db, by, t, A, 'member')).rejects.toThrow(/forbidden/)
    }
    await expect(setRole(db, null, t, E, 'admin')).rejects.toThrow()
    await expect(setRole(db, A, t, A, 'member')).rejects.toThrow(/forbidden/)               // a co-admin cannot step down by RPC either
    await expect(setRole(db, O, t, O, 'member')).rejects.toThrow(/member_not_found/)          // the owner row is never changed
    await expect(setRole(db, O, t, X, 'admin')).rejects.toThrow(/member_not_found/)
    await expect(setRole(db, O, t, E, 'owner')).rejects.toThrow(/invalid_role/)
    await rpc(db, O, 'suspend_member($1, $2)', [t, E])
    await expect(setRole(db, O, t, E, 'admin')).rejects.toThrow(/team_access_suspended/)
    expect(await role(db, t, O)).toBe('owner')
  })

  it('a stopped person never counts: stopping a co-admin frees the place', async () => {
    const { db, t } = await fixture()
    for (const u of [A, B, C]) await setRole(db, O, t, u, 'admin')
    await rpc(db, O, 'suspend_member($1, $2)', [t, A])
    expect(await admins(db, t)).toBe(2)
    await setRole(db, O, t, D, 'admin')
    await rpc(db, O, 'resume_member($1, $2)', [t, A])
    expect(await role(db, t, A)).toBe('member')                                             // back as a plain member, no 4th admin
    expect(await admins(db, t)).toBe(3)
  })
})

describe('what a co-admin can do', () => {
  it('creates, edits and deletes any event (also the owner\'s); the owner edits and deletes the co-admin\'s', async () => {
    const { db, t } = await fixture()
    await setRole(db, O, t, A, 'admin')
    const byOwner = await rpc(db, O, `create_event($1, '練習', now() + interval '1 day')`, [t])
    const byAdmin = await rpc(db, A, `create_event($1, '試合', now() + interval '2 day')`, [t])
    await rpc(db, A, `update_event($1, '練習（変更）', now() + interval '3 day')`, [byOwner])
    await rpc(db, O, `update_event($1, '試合（変更）', now() + interval '4 day')`, [byAdmin])
    const ev = (await db.query<any>('select id, title, created_by, updated_by from public.events order by created_by')).rows
    expect(ev).toEqual([
      { id: byOwner, title: '練習（変更）', created_by: O, updated_by: A },
      { id: byAdmin, title: '試合（変更）', created_by: A, updated_by: O },
    ])
    await rpc(db, A, 'delete_event($1)', [byOwner])
    await rpc(db, O, 'delete_event($1)', [byAdmin])
    expect((await db.query<any>('select deleted_by from public.events order by created_by')).rows.map((r) => r.deleted_by)).toEqual([A, O])  // owner's event deleted by A, A's by the owner
    await expect(rpc(db, D, `create_event($1, 'x', now())`, [t])).rejects.toThrow(/forbidden/)  // a plain member cannot
  })

  it('deleting an event hides its answers from everyone; the rows stay in the DB', async () => {
    const { db, t } = await fixture()
    await setRole(db, O, t, A, 'admin')
    const ev = await rpc(db, O, `create_event($1, '練習', now() + interval '1 day')`, [t])
    const kid = (await rpc(db, D, `register_player($1, 'こども', null, true)`, [t])).player_id
    await rpc(db, D, `set_attendance($1, $2, 'attend', 'よろしく')`, [ev, kid])
    await rpc(db, A, 'delete_event($1)', [ev])
    for (const u of [O, A, D]) {
      expect(await q(db, u, 'select * from public.events')).toEqual([])
      expect(await q(db, u, 'select * from public.attendance')).toEqual([])
    }
    await expect(rpc(db, D, 'event_attendance_summary($1)', [ev])).rejects.toThrow()
    expect((await db.query<any>('select status, comment from public.attendance')).rows).toEqual([{ status: 'attend', comment: 'よろしく' }])
  })

  it('answers only for own registrations: never another family\'s child', async () => {
    const { db, t } = await fixture()
    await setRole(db, O, t, A, 'admin')
    const ev = await rpc(db, A, `create_event($1, '練習', now() + interval '1 day')`, [t])
    const kid = (await rpc(db, D, `register_player($1, 'よその子', null, true)`, [t])).player_id
    const self = (await rpc(db, A, 'register_self($1)', [t])).player_id
    await expect(rpc(db, A, `set_attendance($1, $2, 'absent')`, [ev, kid])).rejects.toThrow(/forbidden/)
    await expect(rpc(db, A, `update_player($1, '改名', null, true)`, [kid])).rejects.toThrow(/forbidden/)
    await rpc(db, A, `set_attendance($1, $2, 'attend')`, [ev, self])
    expect((await db.query<any>('select player_id from public.attendance')).rows).toEqual([{ player_id: self }])
  })

  it('manages the join link (as the terms say), but nothing that is the owner\'s', async () => {
    const { db, t } = await fixture()
    await setRole(db, O, t, A, 'admin')
    expect((await rpc(db, A, 'get_join_link($1)', [t])).token).toBeTruthy()
    await rpc(db, A, 'rotate_join_token($1)', [t])
    await rpc(db, A, 'set_join_open($1, false)', [t])
    await rpc(db, A, 'set_join_open($1, true)', [t])
    for (const [call, p] of [
      ['set_member_role($1, $2, $3)', [t, B, 'admin']], ['remove_member($1, $2)', [t, D]], ['removal_preview($1, $2)', [t, D]],
      ['suspend_member($1, $2)', [t, D]], ['resume_member($1, $2)', [t, D]], ['blocked_members($1)', [t]], ['unblock_member($1, $2)', [t, D]],
      ['request_owner_transfer($1, $2)', [t, A]], ['cancel_owner_transfer($1)', [t]], [`delete_team($1, 'チーム')`, [t]],
    ] as const) {
      await expect(rpc(db, A, call, [...p]), call).rejects.toThrow(/forbidden|not_found|transfer_not_found/)
    }
    expect(await role(db, t, D)).toBe('member')
    expect((await db.query<any>('select count(*) n from public.teams')).rows[0].n).toBe(1)
  })
})

describe('when the rights end (next DB call is refused)', () => {
  const tryCreate = (db: Db, u: string, t: string) => rpc(db, u, `create_event($1, 'x', now())`, [t])
  it('removed by the owner, stopped (and resumed), removed from the team, or left', async () => {
    const { db, t } = await fixture()
    for (const u of [A, B, C]) await setRole(db, O, t, u, 'admin')
    await tryCreate(db, A, t)
    await setRole(db, O, t, A, 'member')
    await expect(tryCreate(db, A, t)).rejects.toThrow(/forbidden/)
    await expect(rpc(db, A, 'rotate_join_token($1)', [t])).rejects.toThrow(/forbidden/)

    await rpc(db, O, 'suspend_member($1, $2)', [t, B])
    await expect(tryCreate(db, B, t)).rejects.toThrow(/forbidden|suspended/)
    await rpc(db, O, 'resume_member($1, $2)', [t, B])
    await expect(tryCreate(db, B, t)).rejects.toThrow(/forbidden/)                       // resumed as a plain member

    await rpc(db, C, 'leave_team($1)', [t])
    await expect(tryCreate(db, C, t)).rejects.toThrow(/forbidden/)
    await setRole(db, O, t, D, 'admin')
    await rpc(db, O, 'remove_member($1, $2)', [t, D])
    await expect(tryCreate(db, D, t)).rejects.toThrow(/forbidden/)
    expect(await admins(db, t)).toBe(0)
    expect((await db.query<any>('select count(*) n from public.events where deleted_at is null')).rows[0].n).toBe(1)  // events stay
  })
})

describe('owner transfer, owner quota and consent', () => {
  it('a co-admin can take over as owner: still one owner, the old owner becomes a plain member, a place is freed', async () => {
    const { db, t } = await fixture()
    for (const u of [A, B, C]) await setRole(db, O, t, u, 'admin')
    await rpc(db, O, 'request_owner_transfer($1, $2)', [t, A])
    await rpc(db, A, 'respond_owner_transfer($1, true)', [t])
    expect([await role(db, t, A), await role(db, t, O)]).toEqual(['owner', 'member'])
    expect(await admins(db, t)).toBe(2)
    await setRole(db, A, t, D, 'admin')                                                    // the new owner appoints
    await expect(setRole(db, O, t, E, 'admin')).rejects.toThrow(/forbidden/)                // the old owner cannot
  })

  it('being a co-admin does not use the owner quota (3 owned teams)', async () => {
    const { db, t } = await fixture()
    await setRole(db, O, t, A, 'admin')
    for (const n of ['1', '2', '3']) await rpc(db, A, 'create_team($1, $2)', [`A${n}`, 'A'])
    await expect(rpc(db, A, `create_team('A4', 'A')`)).rejects.toThrow(/owner_quota_exceeded/)
    expect(Number((await db.query<any>(`select count(*) n from public.team_members where user_id = $1 and role = 'owner'`, [A])).rows[0].n)).toBe(3)
  })

  // The owner's own consent is enforced before any RPC by app_hooks.consent_pre_request (set_member_role is not on its
  // allow-list; tests/db/termsConsent.test.ts). Inside the DB, is_team_admin also requires consent:
  it('with a terms version in force: a co-admin who has not consented cannot manage events; after consent they can', async () => {
    const { db, t } = await fixture()
    await setRole(db, O, t, A, 'admin')
    await db.query(`insert into private.terms_versions (version, effective_at) values ('2026-12-03', now())`)
    await expect(rpc(db, A, `create_event($1, 'x', now())`, [t])).rejects.toThrow()
    await q(db, A, `select public.accept_terms('2026-12-03')`)
    await rpc(db, A, `create_event($1, 'x', now())`, [t])
    expect(Number((await db.query<any>('select count(*) n from private.terms_consents')).rows[0].n)).toBe(1)
  })
})

/** Functions, grants and policies (what a function-only migration could change). */
async function schema(db: Db) {
  return (await db.query<{ k: string }>(`
    select 'fn ' || p.oid::regprocedure || ' def=' || prosecdef || ' vol=' || provolatile::text || ' acl=' || coalesce(proacl::text, '') || ' ' || md5(prosrc) k
      from pg_proc p where pronamespace in ('public'::regnamespace, 'private'::regnamespace, 'app_hooks'::regnamespace)
    union all select 'tbl ' || c.oid::regclass || ' rls=' || c.relrowsecurity || ' acl=' || coalesce(c.relacl::text, '') from pg_class c
      where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace) and c.relkind in ('r', 'i')
    union all select 'col ' || attrelid::regclass || '.' || attname || ' ' || format_type(atttypid, atttypmod) || ' nn=' || attnotnull from pg_attribute
      where attrelid in (select oid from pg_class where relnamespace in ('public'::regnamespace, 'private'::regnamespace) and relkind = 'r')
        and attnum > 0 and not attisdropped
    union all select 'con ' || conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid) from pg_constraint
      where connamespace in ('public'::regnamespace, 'private'::regnamespace)
    union all select 'trg ' || tgrelid::regclass || ' ' || tgname from pg_trigger where not tgisinternal
    union all select 'pol ' || polrelid::regclass || ' ' || polname || ' ' || coalesce(pg_get_expr(polqual, polrelid), '') from pg_policy
    order by 1`)).rows.map((r) => r.k)
}
async function dataHash(db: Db) {
  return (await db.query<{ h: string }>(`select md5(concat_ws('|',
    (select string_agg(to_jsonb(t)::text, ',' order by id) from public.teams t),
    (select string_agg(to_jsonb(m)::text, ',' order by team_id, user_id) from public.team_members m),
    (select string_agg(to_jsonb(p)::text, ',' order by id) from public.players p),
    (select string_agg(to_jsonb(e)::text, ',' order by id) from public.events e),
    (select string_agg(to_jsonb(a)::text, ',' order by event_id, player_id) from public.attendance a))) h`)).rows[0]!.h
}

describe('migration and rollback', () => {
  it('changes only usage_limit and set_member_role, keeps every row; the rollback restores the schema exactly; re-apply works', async () => {
    const { db, t } = await fixture({ before: MIG })
    // Existing data before the migration, including 4 admins (possible with the old function): kept as they are.
    for (const u of [A, B, C, D]) await setRole(db, O, t, u, 'admin')
    const ev = await rpc(db, A, `create_event($1, '練習', now() + interval '1 day')`, [t])
    const kid = (await rpc(db, E, `register_player($1, 'こども', null, true)`, [t])).player_id
    await rpc(db, E, `set_attendance($1, $2, 'attend')`, [ev, kid])
    const s0 = await schema(db), d0 = await dataHash(db)

    await applyMigration(db, MIG)
    const s1 = await schema(db)
    expect(await dataHash(db)).toBe(d0)
    const changed = [...s1.filter((k) => !s0.includes(k)), ...s0.filter((k) => !s1.includes(k))].map((k) => k.split(' ')[1]!.split('(')[0])
    expect([...new Set(changed)].sort()).toEqual(['private.usage_limit', 'set_member_role'])  // (public.* prints without the schema)
    expect(s1.find((k) => k.startsWith('fn set_member_role'))?.split(' acl=')[1]?.split(' ')[0])
      .toBe(s0.find((k) => k.startsWith('fn set_member_role'))?.split(' acl=')[1]?.split(' ')[0])   // same grants
    expect(await admins(db, t)).toBe(4)                                                     // existing admins stay...
    await expect(setRole(db, O, t, E, 'admin')).rejects.toThrow(/admin_limit_exceeded/)       // ...no new one over the limit
    await setRole(db, O, t, D, 'member')
    await setRole(db, O, t, D, 'member')
    await expect(setRole(db, O, t, D, 'admin')).rejects.toThrow(/admin_limit_exceeded/)       // still 3
    const d1 = await dataHash(db)

    await db.exec(DOWN)
    expect(await schema(db)).toEqual(s0)
    expect(await dataHash(db)).toBe(d1)                                                     // the rollback changes no data
    await setRole(db, O, t, D, 'admin')                                                     // old behaviour: no limit
    await applyMigration(db, MIG)
    expect(await schema(db)).toEqual(s1)
  })

  it('the other limits are unchanged', async () => {
    const db = await createDb()
    const r = (await db.query<any>(`select n, private.usage_limit(n) v from unnest(array['teams_joined','team_members','team_children',
      'guardian_children','team_events','events_created_24h','invites_created_24h','child_active_invites','join_attempts_1h','team_admins']) n`)).rows
    expect(Object.fromEntries(r.map((x) => [x.n, x.v]))).toEqual({ teams_joined: 50, team_members: 300, team_children: 500, guardian_children: 20,
      team_events: 2000, events_created_24h: 100, invites_created_24h: 20, child_active_invites: 5, join_attempts_1h: 30, team_admins: 3 })
  })
})

describe('through the real app data layer (supabaseRepo)', () => {
  it('the owner appoints / removes with setMemberRole; the 4th gets the 共同管理者 limit message; a co-admin is refused', async () => {
    const { createSupabaseRepo } = await import('../../app/repo/supabaseRepo')
    const { errorMessage } = await import('../../app/utils/types')
    const { pgliteClient } = await import('./pgliteClient')
    const { db, t } = await fixture()
    const r = (u: string) => createSupabaseRepo(pgliteClient(db, u), () => u)
    for (const u of [A, B, C]) await r(O).setMemberRole(t, u, 'admin')
    const e = await r(O).setMemberRole(t, D, 'admin').then(() => null, (x) => x)
    expect(e?.code).toBe('admin_limit_exceeded')
    expect(errorMessage(e)).toContain('共同管理者は1チーム3人まで')
    expect((await r(A).setMemberRole(t, D, 'admin').then(() => null, (x) => x))?.code).toBe('forbidden')
    await r(O).setMemberRole(t, C, 'member')
    const list = await r(D).listMembers(t)                                                  // a plain member sees names and roles only
    expect(Object.keys(list[0]!).sort()).toEqual(['display_name', 'joined_at', 'role', 'suspended_at', 'user_id'])
    expect(list.filter((m) => m.role === 'admin').map((m) => m.user_id).sort()).toEqual([A, B].sort())
  })
})
