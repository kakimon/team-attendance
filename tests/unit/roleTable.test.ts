// Top page 「役割ごとにできること」: the table matches the rules the server enforces (and that the member
// screen tells the owner when appointing a co-admin), sits between the features and PRO, and fits a phone.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ROLE_ROWS, ROLES } from '../../app/utils/roleTable'
import { CO_ADMIN_LIMIT } from '../../app/utils/teamUsage'

const read = (f: string) => readFileSync(join(import.meta.dirname, '../../app', f), 'utf8')
const landing = read('components/TopLanding.vue')
const can = Object.fromEntries(ROLE_ROWS.map((r) => [r.label, r.can]))

describe('role table content', () => {
  it('three roles, in order, with their one-line descriptions', () => {
    expect(ROLES.map((r) => [r.key, r.label, r.text])).toEqual([
      ['owner', 'オーナー', 'チーム全体を管理する人'],
      ['admin', '共同管理者', 'オーナーから任命され、予定などを管理する人'],
      ['member', 'メンバー', '予定を確認し、出欠を回答する人'],
    ])
    expect(ROLES.map((r) => r.head.join(''))).toEqual(ROLES.map((r) => r.label))   // the header shows the same words
  })

  it('every row, in order: owner / co-admin / member', () => {
    expect(ROLE_ROWS.map((r) => [r.label, r.can])).toEqual([
      ['予定の登録・編集・削除', [true, true, false]],
      ['予定・出欠の確認', [true, true, true]],
      ['自分・家族の出欠回答', [true, true, true]],
      ['参加用URLの管理', [true, true, false]],
      ['共同管理者の任命・解除', [true, false, false]],
      ['メンバーの停止・除外', [true, false, false]],
      ['オーナー交代・チーム削除', [true, false, false]],
    ])
    // the owner can do everything; a member never manages anything
    expect(ROLE_ROWS.every((r) => r.can[0])).toBe(true)
    expect(ROLE_ROWS.filter((r) => r.can[2]).map((r) => r.label)).toEqual(['予定・出欠の確認', '自分・家族の出欠回答'])
  })

  it('agrees with what the owner is told when appointing a co-admin (same rules as the database)', () => {
    const mm = read('components/MemberManagement.vue')
    expect(mm).toContain('予定の登録・編集・削除')                                                     // co-admin: yes
    expect(mm).toContain('参加用URLの再発行・受付の停止と再開')                                         // co-admin: yes
    expect(mm).toContain('メンバーの除外・停止、共同管理者の任命・解除、オーナーの交代、チームの削除はできません') // co-admin: no
    expect(mm).toContain('ほかの人の子どもの出欠も変えられません')
    expect(can['予定の登録・編集・削除'][1] && can['参加用URLの管理'][1]).toBe(true)
    for (const l of ['メンバーの停止・除外', '共同管理者の任命・解除', 'オーナー交代・チーム削除']) expect(can[l][1], l).toBe(false)
  })

  it('notes: one owner, up to the co-admin limit; answers only for oneself and the registered family', () => {
    expect(landing).toContain(`オーナーは1チームにつき1人、共同管理者は最大${CO_ADMIN_LIMIT}人まで設定できます。`)
    expect(ROLE_ROWS.find((r) => r.note)?.label).toBe('自分・家族の出欠回答')
    expect(landing).toContain('※ 出欠を回答できるのは、本人と、自分が回答する人として登録した家族（お子さんなど）の分です。オーナー・共同管理者も、ほかの人の出欠は変更できません。')
  })
})

describe('role table on the top page', () => {
  const tpl = landing.slice(landing.indexOf('<template>'))
  const section = tpl.slice(tpl.indexOf('id="roles"'), tpl.indexOf('id="pro"'))

  it('sits between the features and PRO, with its heading and subtitle', () => {
    const f = tpl.indexOf('id="features"'), r = tpl.indexOf('id="roles"'), p = tpl.indexOf('id="pro"')
    expect(f).toBeGreaterThan(0)
    expect(r).toBeGreaterThan(f)
    expect(p).toBeGreaterThan(r)
    expect(section).toContain('役割ごとにできること')
    expect(section).toContain('チームの運営を、みんなで分担できます。')
  })

  it('a real table: header cells, row headers, a check for yes and 「－」 for no, read out as できる / できない', () => {
    expect(section).toContain('<table class="lp-table">')
    expect(section).toContain('<caption class="sr-only">')
    expect(section).toContain('scope="col"')
    expect(section).toContain('scope="row"')
    expect(section).toContain('<Check class="size-3.5" aria-hidden="true" /><span class="sr-only">できる</span>')
    expect(section).toContain('<span aria-hidden="true">－</span><span class="sr-only">できない</span>')
  })

  it('fits a phone: fixed layout, narrow role columns, line breaks only at 「・」 and 共同 / 管理者, readable sizes', () => {
    expect(landing).toMatch(/\.lp-table \{ width: 100%; table-layout: fixed;/)
    expect(landing).toContain('.lp-col-role { width: 3.9rem; }')
    expect(landing).toContain('.lp-table th { word-break: keep-all; overflow-wrap: anywhere; }')
    expect(section).toContain(`row.label.split('・')`)
    expect(section).toContain('<wbr v-if="j">')
    // never smaller than 11px (headers on 320px phones); rows 13px, 14px from 640px
    expect(landing).toContain('font-size: 0.8125rem; }')
    expect(landing).not.toMatch(/\.lp-table[^{]*\{[^}]*font-size: 0\.(5|6[0-7])/)
  })

  it('320px phones: the main heading and the phone menu fit without horizontal scrolling (no overflow hiding)', () => {
    // 「チームの予定と出欠を、」 is about 325px wide: under 360px it breaks after 「予定と」; same font size, wider screens unchanged
    expect(landing).toContain('チームの予定と<br class="min-[360px]:hidden">出欠を、<wbr>かんたんに。')
    expect(landing).toContain('text-[1.9rem] font-bold leading-tight tracking-tight [word-break:keep-all] sm:text-[2.6rem]')
    expect(landing).toContain('@media (max-width: 359px) { .lp-subnav .lp-navlink { padding: 0.45rem 0.45rem; white-space: nowrap; } }')
    expect(landing).not.toMatch(/overflow-x:\s*hidden|overflow-x-hidden|overflow-x-clip/)
  })

  it('changes nothing else: PRO and the main visual are as before, no ad code', () => {
    expect(landing).toContain('<h2 id="pro-title" class="lp-h2 mt-4">みんなの出欠 PRO</h2>')
    expect(landing).toContain('app-pc.webp')
    expect(section).not.toMatch(/adsbygoogle|pagead|AdSlot/)
  })
})
