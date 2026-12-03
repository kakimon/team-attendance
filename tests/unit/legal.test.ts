// Draft legal / contact pages (left out of a public export made with --without-legal-drafts):
// readable without login, consistent operator details, never marked final while undecided.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LEGAL_DOCS_FINAL, LEGAL_ENACTED_DATE, legalEnactedLabel } from '../../app/utils/operator'
import { LEGAL_NAV } from '../../app/legal/nav'

const root = join(import.meta.dirname, '../../app')
const page = (f: string) => readFileSync(join(root, 'pages', f), 'utf8')
const LEGAL = ['terms.vue', 'privacy.vue', 'contact.vue']
const pendingCount = (src: string) => (src.match(/<PendingItem\b/g) ?? []).length

describe('legal pages', () => {
  it('are public (no login) by their own page meta, and the link list matches the pages', () => {
    for (const f of LEGAL) expect(page(f)).toContain('definePageMeta({ public: true })')
    expect(LEGAL_NAV.map((l) => l.to)).toEqual(LEGAL.map((f) => '/' + f.replace('.vue', '')))
  })

  it('carry no undecided markers, and are final only together with the enactment date', () => {
    expect(LEGAL.reduce((n, f) => n + pendingCount(page(f)), 0)).toBe(0)
    expect(LEGAL_ENACTED_DATE).toMatch(LEGAL_DOCS_FINAL ? /^\d{4}-\d{2}-\d{2}$/ : /^(\d{4}-\d{2}-\d{2})?$/)
    if (LEGAL_DOCS_FINAL) expect(legalEnactedLabel()).not.toBe('')
  })

  it('show the enactment date on the terms and privacy policy', () => {
    for (const f of ['terms.vue', 'privacy.vue']) expect(page(f)).toContain(':enacted="legalEnactedLabel()"')
    expect(legalEnactedLabel('2026-12-10')).toBe('2026年12月10日')
    expect(legalEnactedLabel('')).toBe('')
    expect(legalEnactedLabel('2026/12/10')).toBe('')
  })

  it('terms and privacy show the draft banner while not final', () => {
    for (const f of ['terms.vue', 'privacy.vue']) expect(page(f)).toContain(':draft="!LEGAL_DOCS_FINAL"')
  })

  it('use the shared operator constants (no hard-coded operator or contact details)', () => {
    for (const f of LEGAL) expect(page(f)).not.toMatch(/Imagimo|forms\.gle|@gmail\.com/)
  })
})
