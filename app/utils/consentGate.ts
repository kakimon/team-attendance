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

/**
 * What the team list does for a logged-in user, from the consent check:
 *  - 'consent': not accepted -> go to the consent screen before anything is fetched
 *  - 'ok':      accepted (or no version in force) -> load the teams
 *  - 'unknown': the check itself failed (network) -> say so; never show it as "no teams" or a team error
 */
export type LoginGate = 'ok' | 'consent' | 'unknown'
export async function loginGate(check: () => Promise<{ accepted: boolean }>): Promise<LoginGate> {
  try {
    return (await check()).accepted ? 'ok' : 'consent'
  } catch {
    return 'unknown'
  }
}

/**
 * The signed-in account changed while a page was open (login finished in another tab, or a switch
 * to another account), so the checks done when the page opened no longer apply. Token refreshes keep
 * the same id; a sign-out is handled by the page showing the logged-out view.
 */
export function isNewLogin(prev: string | null | undefined, next: string | null | undefined): boolean {
  return !!next && next !== prev
}
