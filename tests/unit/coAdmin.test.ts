// Co-admins (共同管理者 = role 'admin'): data layer request, demo repo rules (same as the server), and the screens.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEMO_TEAM_ID, createMockRepo } from '../../app/repo/mockRepo'
import { createSupabaseRepo, type DbClient } from '../../app/repo/supabaseRepo'
import { CO_ADMIN_LIMIT } from '../../app/utils/teamUsage'
import { ERROR_MESSAGE } from '../../app/utils/types'

const APP = join(import.meta.dirname, '../../app')
const read = (f: string) => readFileSync(join(APP, f), 'utf8')

describe('data layer', () => {
  it('uses the existing set_member_role RPC with exactly its arguments', async () => {
    const calls: { fn: string; args?: Record<string, unknown> }[] = []
    const db = {
      from: () => { throw new Error('not used') },
      rpc: (fn: string, args?: Record<string, unknown>) => { calls.push({ fn, args }); return Promise.resolve({ data: null, error: null }) },
    } as unknown as DbClient
    const repo = createSupabaseRepo(db, () => 'me')
    await repo.setMemberRole('t', 'u', 'admin')
    await repo.setMemberRole('t', 'u', 'member')
    expect(calls).toEqual([
      { fn: 'set_member_role', args: { p_team_id: 't', p_user_id: 'u', p_role: 'admin' } },
      { fn: 'set_member_role', args: { p_team_id: 't', p_user_id: 'u', p_role: 'member' } },
    ])
  })

  it('the limit matches the migration, and its error has a message', () => {
    expect(CO_ADMIN_LIMIT).toBe(3)
    const mig = readFileSync(join(import.meta.dirname, '../../supabase/migrations/20261204000000_co_admin_limit.sql'), 'utf8')
    expect(mig).toContain(`when 'team_admins'          then ${CO_ADMIN_LIMIT}`)
    expect(ERROR_MESSAGE.admin_limit_exceeded).toContain('共同管理者は1チーム3人まで')
  })
})

describe('demo repo (same rules as the server)', () => {
  it('only the owner appoints; at most 3; never the owner, a stopped person or an unknown role', async () => {
    let who = 'u-new'
    const repo = createMockRepo(() => who, () => '')
    who = 'u-coach'
    const token = (await repo.getJoinLink(DEMO_TEAM_ID)).token!
    who = 'u-new'
    await repo.joinByToken(token, '新規')
    who = 'u-coach'
    for (const u of ['u-tanaka-f', 'u-tanaka-m', 'u-sato']) await repo.setMemberRole(DEMO_TEAM_ID, u, 'admin')
    await repo.setMemberRole(DEMO_TEAM_ID, 'u-sato', 'admin')                               // already: no change
    await expect(repo.setMemberRole(DEMO_TEAM_ID, 'u-new', 'admin')).rejects.toMatchObject({ code: 'admin_limit_exceeded' })
    await expect(repo.setMemberRole(DEMO_TEAM_ID, 'u-coach', 'member')).rejects.toMatchObject({ code: 'member_not_found' })
    await expect(repo.setMemberRole(DEMO_TEAM_ID, 'u-new', 'owner' as 'admin')).rejects.toMatchObject({ code: 'invalid_role' })
    await repo.setMemberRole(DEMO_TEAM_ID, 'u-sato', 'member')
    await repo.setMemberRole(DEMO_TEAM_ID, 'u-new', 'admin')
    who = 'u-new'                                                                           // a co-admin cannot appoint
    await expect(repo.setMemberRole(DEMO_TEAM_ID, 'u-sato', 'admin')).rejects.toMatchObject({ code: 'forbidden' })
    const roles = Object.fromEntries((await repo.listMembers(DEMO_TEAM_ID)).map((m) => [m.user_id, m.role]))
    expect(roles).toMatchObject({ 'u-coach': 'owner', 'u-tanaka-f': 'admin', 'u-tanaka-m': 'admin', 'u-new': 'admin', 'u-sato': 'member' })
    who = 'u-coach'
    await repo.suspendMember(DEMO_TEAM_ID, 'u-sato')
    await repo.setMemberRole(DEMO_TEAM_ID, 'u-new', 'member')
    await expect(repo.setMemberRole(DEMO_TEAM_ID, 'u-sato', 'admin')).rejects.toMatchObject({ code: 'team_access_suspended' })
  })
})

describe('screens (source checks)', () => {
  const mm = read('components/MemberManagement.vue')
  const editor = read('components/EventEditor.vue')

  it('member list: appoint / remove buttons only for the owner, never for the owner row or a stopped person; n/3 shown', () => {
    expect(mm).toContain(`const ROLE = { owner: 'オーナー', admin: '共同管理者', member: 'メンバー' } as const`)
    expect(mm).toContain('共同管理者 {{ adminCount }}/{{ CO_ADMIN_LIMIT }}人')
    // The buttons sit inside the owner-only block (v-if="isOwner && m.user_id !== snap.me.user_id")
    const block = mm.slice(mm.indexOf(`<div v-if="isOwner && m.user_id !== snap.me.user_id"`), mm.indexOf('</li>', mm.indexOf('共同管理者から外す')))
    expect(block).toContain(`v-if="!m.suspended_at && m.role === 'member'"`)
    expect(block).toContain(`v-if="!m.suspended_at && m.role === 'admin'"`)
    expect(block).toContain(':disabled="busy || adminFull"')
    expect(block).toContain('共同管理者にする')
    expect(block).toContain('共同管理者から外す')
    expect(mm).toContain('repo.setMemberRole(teamId.value, m.user_id, role)')
    // appointing / removing is not destructive: neutral dialog; every other dialog keeps the red default
    expect(mm).toContain(`<ConfirmDialog :open="!!roleTarget" :busy="busy" tone="neutral"`)
    const dlg = read('components/ui/ConfirmDialog.vue')
    expect(dlg).toContain(`:class="tone === 'neutral' ? 'btn-primary' : 'btn-error'"`)
    expect(mm.match(/tone="neutral"/g)).toHaveLength(1)
  })

  it('the confirmation says what a co-admin can and cannot do; no new personal data is read', () => {
    for (const w of ['予定の登録・編集・削除', 'オーナーが作った予定も含む', '参加用URLの再発行・受付の停止と再開',
      'メンバーの除外・停止、共同管理者の任命・解除、オーナーの交代、チームの削除はできません', 'ほかの人の子どもの出欠も変えられません',
      'この人が作った予定と、登録・出欠はそのまま残ります']) expect(mm).toContain(w)
    // Only the existing member list (names and roles) is used: no guardian links, children or answers are fetched here.
    expect(mm).not.toMatch(/player_guardians|guardiansOf|listPlayers|loadTeam|attendance/)
  })

  it('deleting an event: the dialog says the answers become invisible to everyone', () => {
    const dialog = editor.slice(editor.indexOf('<ConfirmDialog'), editor.indexOf('</ConfirmDialog>'))
    expect(dialog).toContain('この予定の出欠回答 {{ answerCount }} 件は、オーナー・共同管理者を含め、誰からも見えなくなります。')
    expect(dialog).toContain('画面から元に戻すことはできません')
  })

  it('the role is shown as 共同管理者 everywhere it is displayed', () => {
    expect(read('components/TeamShell.vue')).toContain(`admin: '共同管理者'`)
    expect(read('pages/index.vue')).toContain(`admin: '共同管理者'`)
    expect(read('pages/account/delete.vue')).toContain('>共同管理者</span>')
    for (const f of ['components/MemberManagement.vue', 'components/TeamShell.vue', 'pages/index.vue', 'pages/account/delete.vue']) {
      expect(read(f), f).not.toMatch(/admin: '管理者'|>管理者<\/span>/)
    }
    for (const f of ['pages/t/[token]/admin.vue', 'pages/t/[token]/events/[eventId].vue']) {
      expect(read(f), f).toContain('オーナー・共同管理者のみ利用できます')
    }
  })
})
