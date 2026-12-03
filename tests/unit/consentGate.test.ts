import { describe, expect, it } from 'vitest'
import { consentPath, needsConsentCheck } from '../../app/utils/consentGate'

describe('which pages wait for consent (logged-in users)', () => {
  it('team list, team pages, join / invite pages, account, team creation: yes', () => {
    for (const p of ['/', '/t/abc', '/t/abc/settings', '/join/x', '/invite/x', '/j', '/account', '/teams/new', '/help/'])
      expect(needsConsentCheck(p, false), p).toBe(true)
  })
  it('the consent screen, login return, account deletion and public (legal) pages: no', () => {
    for (const p of ['/consent', '/auth/callback', '/account/delete', '/account/delete/', '/account/deleted'])
      expect(needsConsentCheck(p, false), p).toBe(false)
    expect(needsConsentCheck('/a-public-page', true)).toBe(false)   // legal pages declare public: true
    expect(needsConsentCheck('/help', true)).toBe(false)
  })
})

describe('consent screen address keeps where the user was going', () => {
  it('in-app paths are kept; outside addresses are dropped', () => {
    expect(consentPath('/join/tok?x=1')).toEqual({ path: '/consent', query: { redirect: '/join/tok?x=1' } })
    expect(consentPath('/')).toEqual({ path: '/consent' })
    expect(consentPath('//evil.example')).toEqual({ path: '/consent' })
    expect(consentPath('https://evil.example/')).toEqual({ path: '/consent' })
  })
})
