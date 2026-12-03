// Links to the draft legal pages. Kept in this folder on purpose: an export with
// --without-legal-drafts removes it together with the pages, and then no link to them
// exists anywhere in the build (useLegalLinks loads this file optionally).
import type { LegalNavItem } from '../utils/legalLinks'

export const LEGAL_NAV: readonly LegalNavItem[] = [
  { to: '/terms', label: '利用規約', icon: 'terms' },
  { to: '/privacy', label: 'プライバシーポリシー', icon: 'privacy' },
  { to: '/contact', label: 'お問い合わせ', icon: 'contact' },
]
