export default defineNuxtRouteMiddleware(async (to) => {
  const { $appMode } = useNuxtApp()
  if ($appMode === 'misconfigured') return // app.vue shows the setup error
  const auth = useAuth()
  await auth.init()
  const isPublic = isPublicPath(to.path) || to.meta.public === true
  if (!auth.user.value) {
    if (isPublic) return
    return navigateTo({ path: '/', query: { redirect: to.fullPath } })
  }
  // Logged in: the terms must be accepted before any team data is shown (the database also refuses).
  // Checked here, before the page renders, so a page never shows an empty list while consent is missing.
  if (!needsConsentCheck(to.path, to.meta.public === true)) return
  const status = await useConsent().ensure().catch(() => null) // network trouble: the page shows its own error
  if (status && !status.accepted) return navigateTo(consentPath(to.fullPath))
})
