import type { ConsentStatus } from '~/utils/types'

interface Cached { uid: string; status: ConsentStatus; at: number }

/**
 * The logged-in user's consent to the current terms, cached per tab.
 * A positive answer is re-checked after CONSENT_RECHECK_MS (a revised version may have started);
 * `ensure(true)` always asks the server (used when a page unexpectedly finds no data).
 */
export function useConsent() {
  const { user } = useAuth()
  const cache = useState<Cached | null>('consent:status', () => null)

  async function ensure(force = false): Promise<ConsentStatus> {
    const uid = user.value?.id
    if (!uid) throw new Error('not_authenticated')
    const c = cache.value
    if (!force && c && c.uid === uid && (!c.status.accepted || Date.now() - c.at < CONSENT_RECHECK_MS)) return c.status
    const status = await useRepo().consentStatus()
    cache.value = { uid, status, at: Date.now() }
    return status
  }

  async function accept(version: string): Promise<ConsentStatus> {
    const uid = user.value?.id
    if (!uid) throw new Error('not_authenticated')
    const status = await useRepo().acceptTerms(version)
    cache.value = { uid, status, at: Date.now() }
    return status
  }

  /** Page found no data: if the terms are what stopped it, go to the consent screen. Returns true then. */
  async function redirectIfNeeded(target: string): Promise<boolean> {
    const s = await ensure(true).catch(() => null)
    if (!s || s.accepted) return false
    await navigateTo(consentPath(target), { replace: true })
    return true
  }

  return { ensure, accept, redirectIfNeeded, cached: cache }
}
