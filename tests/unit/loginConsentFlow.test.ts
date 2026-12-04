// After login, the consent check comes before any team data — also when the login finishes while the
// top page is already open (Supabase shares a login from another tab via onAuthStateChange, which runs
// neither the route middleware nor the page setup again). Regression: the page then stayed on two empty
// cards and 「所有数を取得できませんでした」 until reloaded.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { isNewLogin, loginGate } from '../../app/utils/consentGate'

const APP = join(import.meta.dirname, '../../app')
const read = (f: string) => readFileSync(join(APP, f), 'utf8')

describe('login gate decides before anything is fetched', () => {
  it('not accepted -> consent screen; accepted -> teams; check failed -> unknown (not a team error)', async () => {
    expect(await loginGate(async () => ({ accepted: false }))).toBe('consent')
    expect(await loginGate(async () => ({ accepted: true }))).toBe('ok')
    expect(await loginGate(async () => { throw new Error('network') })).toBe('unknown')
  })
})

describe('which account changes count as a new login on an open page', () => {
  it('first login (other tab), account switch: yes; token refresh, sign-out, nothing: no', () => {
    expect(isNewLogin(undefined, 'a')).toBe(true)   // logged out -> logged in while the page was open
    expect(isNewLogin(null, 'a')).toBe(true)
    expect(isNewLogin('a', 'b')).toBe(true)         // switched to another account
    expect(isNewLogin('a', 'a')).toBe(false)        // token refresh / INITIAL_SESSION: same person
    expect(isNewLogin('a', undefined)).toBe(false)  // signed out: the page shows the logged-out view
    expect(isNewLogin(undefined, undefined)).toBe(false)
  })
})

describe('team list page (source checks)', () => {
  const page = read('pages/index.vue')
  const after = page.slice(page.indexOf('async function afterLogin'), page.indexOf('if (user.value) await afterLogin()'))

  it('a login that finishes while the page is open runs the same steps as opening the page', () => {
    const w = page.slice(page.indexOf('watch(() => user.value?.id'), page.indexOf('/** intent'))
    expect(w).toContain('if (isNewLogin(prev, id)) afterLogin()')
    // any account change (sign-out included) forgets the earlier confirmation before anything mounts
    expect(w).toContain('if (id !== prev) consentOkFor.value = null')
    expect(w.indexOf('consentOkFor.value = null')).toBeLessThan(w.indexOf('afterLogin()'))
    // demo login relies on the same watch (no second, racing call)
    const demo = page.slice(page.indexOf('async function demo'), page.indexOf('}', page.indexOf('async function demo')))
    expect(demo).not.toContain('afterLogin')
  })

  it('consent is checked first: no team, suspension or deletion request before it', () => {
    const gate = after.indexOf('loginGate(() => useConsent().ensure())')
    expect(gate).toBeGreaterThan(0)
    for (const call of ['myTeams()', 'mySuspendedMemberships()', 'deletionPreview()']) {
      expect(after.indexOf(call), call).toBeGreaterThan(gate)
    }
    expect(after).toContain(`if (gate === 'consent') return navigateTo(consentPath(route.fullPath), { replace: true })`)
    expect(after).toContain(`if (gate === 'unknown') { consentUnknown.value = true; return }`)
    // the owner-transfer box fetches its own data: it waits until consent is confirmed for this account
    expect(page).toContain('<OwnerTransferInbox v-if="consentOkFor && consentOkFor === user.id"')
  })

  it('a failed consent check is not shown as a team error: own message, no skeleton, no team count', () => {
    expect(page).toContain('<div v-if="consentUnknown" role="alert"')
    expect(page).toContain('利用規約への同意状況を確認できませんでした')
    expect(page).toContain('<div v-else-if="teams === null && !error" class="space-y-3">')
    expect(page).toContain('<OwnedTeamUsage v-if="!consentUnknown"')
  })

  it('the route middleware still checks consent before every protected page (unchanged)', () => {
    const mw = read('middleware/auth.global.ts')
    expect(mw).toContain('if (!needsConsentCheck(to.path, to.meta.public === true)) return')
    expect(mw).toContain('if (status && !status.accepted) return navigateTo(consentPath(to.fullPath))')
  })

  it('logout and account deletion stay reachable without consent', async () => {
    const { needsConsentCheck } = await import('../../app/utils/consentGate')
    for (const p of ['/consent', '/account/delete', '/account/deleted', '/auth/callback']) expect(needsConsentCheck(p, false), p).toBe(false)
    expect(read('pages/consent.vue')).toMatch(/signOut|ログアウト/)
  })
})
