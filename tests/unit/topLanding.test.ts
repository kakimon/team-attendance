// Top page (logged out): usage numbers cached for 24 hours per browser, the page structure, and the existing
// login / invitation / legal-link wiring kept.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createMockRepo, MOCK_USERS } from '../../app/repo/mockRepo'
import { formatCount, loadServiceStats, STATS_TTL_MS } from '../../app/utils/serviceStats'
import type { ServiceStats } from '../../app/utils/types'

const read = (f: string) => readFileSync(join(import.meta.dirname, '../../app', f), 'utf8')
const S: ServiceStats = { users: 1234, teams: 56, answers: 7890, counted_at: '2026-11-26T00:00:00Z' }
function memoryStore() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m }
}

describe('loadServiceStats (24-hour cache)', () => {
  it('asks the server once, then serves the cached numbers for 24 hours', async () => {
    expect(STATS_TTL_MS).toBe(24 * 60 * 60 * 1000)
    const store = memoryStore(); const fetch = vi.fn(async () => S)
    expect(await loadServiceStats(fetch, store, 1000)).toEqual(S)
    expect(await loadServiceStats(fetch, store, 1000 + STATS_TTL_MS - 1)).toEqual(S)
    expect(fetch).toHaveBeenCalledTimes(1)
    await loadServiceStats(fetch, store, 1000 + STATS_TTL_MS)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('a failed request falls back to older numbers, or hides them (null); never throws', async () => {
    const store = memoryStore()
    await loadServiceStats(async () => S, store, 0)
    expect(await loadServiceStats(async () => { throw new Error('network') }, store, STATS_TTL_MS * 3)).toEqual(S)
    expect(await loadServiceStats(async () => { throw new Error('network') }, memoryStore(), 0)).toBeNull()
    expect(await loadServiceStats(async () => null, memoryStore(), 0)).toBeNull()           // older database: hidden
  })

  it('broken or blocked storage does not break the page', async () => {
    const broken = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
    expect(await loadServiceStats(async () => S, broken, 0)).toEqual(S)
    const store = memoryStore(); store.m.set('service-stats:v1', '{"at":0,"stats":{"users":-1}}')
    const fetch = vi.fn(async () => S)
    expect(await loadServiceStats(fetch, store, 1)).toEqual(S)                                // invalid cache ignored
    expect(await loadServiceStats(async () => S, null, 0)).toEqual(S)
  })

  it('formats counts the Japanese way', () => {
    expect(formatCount(1234567)).toBe('1,234,567')
    expect(formatCount(0)).toBe('0')
  })
})

describe('demo repo', () => {
  it('gives the three counts', async () => {
    const s = await createMockRepo(() => 'u-coach', () => '').serviceStats()
    expect(s).toMatchObject({ users: MOCK_USERS.length })
    expect(s!.teams).toBeGreaterThan(0)
    expect(s!.answers).toBeGreaterThanOrEqual(0)
  })
})

describe('top page', () => {
  const landing = read('components/TopLanding.vue')
  const index = read('pages/index.vue')

  it('has the agreed sections, in order', () => {
    const order = ['<header', 'aria-hidden="true" />ログイン', 'チームの予定と出欠を、', 'ログインしてはじめる', 'app-pc.webp', 'app-phone.webp',
      'id="stats-title"', 'id="features"', 'id="roles"', 'id="pro"', 'COMING SOON', 'id="start"', '<footer']
    const tpl = landing.slice(landing.indexOf('<template>'))
    let last = -1
    for (const s of order) { const i = tpl.indexOf(s, last + 1); expect(i, s).toBeGreaterThan(last); last = i }
    for (const l of ['主な機能', 'PRO（開発予定）', 'はじめ方']) expect(landing).toContain(`label: '${l}'`)   // header navigation
    for (const l of ['登録ユーザー', '利用チーム', '出欠の回答']) expect(landing).toContain(l)
    for (const l of ['予定の共有・出欠確認', 'チームでの利用', '家族の参加もかんたん']) expect(landing).toContain(l)
    for (const l of ['Googleアカウントでログイン', 'チームを作成または参加', '予定を登録して出欠を集める']) expect(landing).toContain(l)
    for (const l of ['to="/help"', 'useLegalLinks()', '運営者情報', 'OPERATOR_NAME']) expect(landing).toContain(l)
    expect(landing).not.toMatch(/いま記録されている回答の数|時間ごとに更新/)            // no note under the numbers
  })

  it('announces PRO only as planned: no price, no start date, basic use stays free', () => {
    const tpl = landing.slice(landing.indexOf('<template>'))
    const pro = tpl.slice(tpl.indexOf('id="pro"'), tpl.indexOf('id="start"')).replaceAll('<wbr>', '')
    for (const l of ['みんなの出欠 PRO', 'もっと多くのチームを、広告なしで快適に。', 'PRO版は開発予定です。機能・提供時期は変更になる場合があります。']) expect(pro).toContain(l)
    for (const l of ['4チーム目以降の作成に対応予定', 'オーナーとして3チームまで作成・所有できます', '広告なしで利用できる予定',
      'PRO版では広告を表示しない方針です', 'メンバー・保護者は引き続き無料', 'チームのオーナーだけの予定']) expect(landing).toContain(l)
    expect(landing).toContain('基本機能を無料でご利用いただけます。')                      // main visual
    expect(landing).not.toMatch(/[0-9０-９,]+\s*円|¥|\$\s*[0-9]|月額|年額|税込|提供開始日|20[0-9]{2}年[0-9]+月/)
    expect(landing).not.toMatch(/checkout|stripe|subscription|payment/i)
    expect(landing).not.toMatch(/無料のサービスです|すべての機能を無料|無制限|何チームでも/)   // must not contradict the 3-team owner limit
  })

  it('uses only the two bundled app screenshots (small WebP files)', () => {
    const dir = join(import.meta.dirname, '../../app/public/landing')
    for (const f of ['app-pc.webp', 'app-phone.webp']) {
      const buf = readFileSync(join(dir, f))
      expect(buf.subarray(8, 12).toString('ascii'), f).toBe('WEBP')
      expect(buf.length, f).toBeLessThan(80 * 1024)
    }
  })

  it('keeps the existing login, invitation and in-app-browser handling', () => {
    expect(index).toContain('signInWithGoogle(loginTarget(redirect, intent))')
    expect(index).toContain('<TopLanding v-else')
    expect(index).toContain('@login="google"')
    expect(landing).toContain("家族から招待されています")
    expect(landing).toContain('ブラウザで開いてください')
    expect(landing).toContain("@click=\"start('create')\"")
  })

  it('shows no e-mail address, loads no ad code (ads are only mentioned as a plan), and reads only the public counts', () => {
    expect(landing).not.toMatch(/@[a-z0-9-]+\.[a-z]{2,}|mailto:|PRIVACY_EMAIL/)
    expect(landing).not.toMatch(/adsbygoogle|googlesyndication|pagead2|ca-pub-|AdSlot|adsense|loadAdsense/i)
    expect(landing).toContain('useRepo().serviceStats()')
    expect(landing).not.toMatch(/myTeams|loadTeam|listMembers/)
  })
})
