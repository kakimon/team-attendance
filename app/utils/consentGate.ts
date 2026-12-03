import { safeRedirect } from './safeRedirect'
/**
 * Terms consent gate (client side; the database enforces the same rule on its own).
 *
 * Pages a logged-in user can open WITHOUT having accepted the current terms:
 *  - the consent screen itself and the login return page
 *  - account deletion: someone who does not agree must still be able to leave
 *  - pages that declare themselves public (the legal pages, so the terms can be read first)
 * Everything else — including the team list at '/' — waits for consent.
 */
const EXEMPT = new Set(['/consent', '/auth/callback', '/account/delete', '/account/deleted'])

export function needsConsentCheck(path: string, metaPublic: boolean): boolean {
  if (metaPublic) return false
  return !EXEMPT.has(path.replace(/\/+$/, '') || '/')
}

/** How long a positive answer is trusted before asking the server again (a new version may start). */
export const CONSENT_RECHECK_MS = 5 * 60_000

/** The consent screen address, keeping where the user was going (same rules as the login redirect). */
export function consentPath(target: string) {
  const to = safeRedirect(target, '/')
  return to === '/' ? { path: '/consent' } : { path: '/consent', query: { redirect: to } }
}
