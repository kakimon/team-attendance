// Operator / contact details shown on the public pages (confirmed by the operator).
export const SERVICE_NAME = 'みんなの出欠'
export const OPERATOR_NAME = 'Imagimo（イマジモ）'
/** General questions, bug reports (Google Forms). */
export const CONTACT_FORM_URL = 'https://forms.gle/qp3Vs6sSog2GkSG97'
/**
 * Enactment date of the terms and privacy policy (YYYY-MM-DD): the real release day, and the same
 * string as the consent version registered afterwards. Set on release day together with LEGAL_DOCS_FINAL.
 */
export const LEGAL_ENACTED_DATE = '2026-12-03'

/** '2026-12-10' -> '2026年12月10日' ('' while not set). */
export function legalEnactedLabel(date: string = LEGAL_ENACTED_DATE): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  return m ? `${m[1]}年${Number(m[2])}月${Number(m[3])}日` : ''
}

/**
 * Terms / privacy policy are not yet approved: production builds do not link to them and the
 * public export refuses them (or leaves them out with --without-legal-drafts).
 * Set to true only on release day, with LEGAL_ENACTED_DATE (tests/unit/legal.test.ts enforces this).
 */
export const LEGAL_DOCS_FINAL = true
