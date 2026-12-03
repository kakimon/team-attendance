<script setup lang="ts">
// 規約への同意（ログイン後、今の版に同意していない人だけ）。新規・既存・招待経由・改定後とも同じ画面。
// 同意しない人には、ログアウトと退会の入口を示す（データは消さない）。
import { ExternalLink, FileText, LogOut, ShieldCheck, TriangleAlert, UserX } from 'lucide-vue-next'
import type { ConsentStatus } from '~/utils/types'

const route = useRoute()
const { signOut } = useAuth()
const consent = useConsent()
const redirect = safeRedirect(route.query.redirect, '/')
/** Full texts must be readable before agreeing (they are left out of builds without final legal pages). */
const docs = useLegalLinks().filter((l) => l.icon === 'terms' || l.icon === 'privacy')
const canAgree = computed(() => docs.length === 2)

const POINTS = [
  'チームの予定・出欠情報は、参加メンバー間で共有されます。',
  '保護者が登録したお子さまの情報も、チーム内で共有されます。',
  '個人情報は、サービスの提供・運営に必要な範囲で取り扱います。',
]

const status = ref<ConsentStatus | null>(null)
const error = ref('')
const notice = ref('')
const busy = ref(false)
const declined = ref(false)

async function load() {
  error.value = ''
  try {
    status.value = await consent.ensure(true)
    if (status.value.accepted) await navigateTo(redirect, { replace: true })
  } catch (e) { error.value = errorMessage(e) }
}
await load()

async function agree() {
  if (!status.value?.current_version || busy.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    await consent.accept(status.value.current_version)
    await navigateTo(redirect, { replace: true })
  } catch (e) {
    if (e instanceof RepoError && e.code === 'terms_version_mismatch') {
      // The terms changed while this screen was open: show the new version before asking again.
      await load()
      notice.value = errorMessage(e)
    } else error.value = errorMessage(e)
  } finally { busy.value = false }
}

async function logout() {
  await signOut()
  await navigateTo('/', { replace: true })
}
</script>

<template>
  <div>
    <AppHeader :title="status?.previous_version ? '利用規約が改定されました' : '利用規約への同意'" subtitle="みんなの出欠" hide-account />
    <main class="mx-auto max-w-md space-y-4 px-4 py-5">
      <EmptyState v-if="error && !status" :icon="TriangleAlert" tone="error" title="読み込めませんでした" :text="error">
        <button class="btn btn-brand" @click="load">もう一度読み込む</button>
      </EmptyState>

      <template v-else-if="status && !status.accepted">
        <AppCard :title="status.previous_version ? '改定後の内容をご確認ください' : 'ご利用の前にご確認ください'" :icon="ShieldCheck">
          <p class="text-sm text-base-content/75">
            <template v-if="status.previous_version">利用規約・プライバシーポリシーを改定しました（{{ status.current_version }} 版）。続けて使うには、改定後の内容への同意が必要です。</template>
            <template v-else>「みんなの出欠」を使うには、利用規約とプライバシーポリシーへの同意が必要です（{{ status.current_version }} 版）。</template>
          </p>
          <ul class="mt-3 space-y-2" aria-label="主な内容">
            <li v-for="(p, i) in POINTS" :key="i" class="flex gap-2 text-sm">
              <span class="grid size-5 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-bold text-primary">{{ i + 1 }}</span>
              <span>{{ p }}</span>
            </li>
          </ul>
          <p class="mt-3 text-xs text-base-content/60">上は主な内容です。必ず全文をお読みください。</p>
          <div v-if="canAgree" class="mt-3 grid gap-2">
            <NuxtLink v-for="d in docs" :key="d.to" :to="d.to" target="_blank" rel="noopener"
              class="btn btn-outline btn-sm justify-start border-base-300">
              <FileText class="size-4" />{{ d.label }}（全文）<ExternalLink class="ml-auto size-4 opacity-60" />
            </NuxtLink>
          </div>
          <p v-else role="alert" class="mt-3 rounded-box bg-warning/15 p-3 text-sm">
            規約の全文を表示できません。時間をおいてから、もう一度お試しください。
          </p>
        </AppCard>

        <p v-if="notice" role="status" class="rounded-box bg-info/10 p-3 text-sm">{{ notice }}</p>
        <p v-if="error" role="alert" class="rounded-box bg-error/10 p-3 text-sm text-error">{{ error }}</p>

        <div class="grid gap-2">
          <button class="btn btn-brand" :disabled="!canAgree || busy" @click="agree">
            <span v-if="busy" class="loading loading-spinner loading-sm" />同意して続ける
          </button>
          <button class="btn btn-ghost btn-sm" :aria-expanded="declined" @click="declined = !declined">同意しない</button>
        </div>

        <AppCard v-if="declined" title="同意しない場合" :icon="UserX" tight>
          <p class="text-sm text-base-content/75">同意しない間は、チームの情報を表示・操作できません。登録した内容は削除されず、そのまま残ります。</p>
          <p class="mt-2 text-sm text-base-content/75">あとで同意すれば、これまでどおり使えます。利用をやめる場合は、アカウントを削除（退会）できます。</p>
          <div class="mt-3 grid gap-2">
            <button class="btn btn-outline btn-sm border-base-300" @click="logout"><LogOut class="size-4" />ログアウトする</button>
            <NuxtLink to="/account/delete" class="btn btn-outline btn-error btn-sm"><UserX class="size-4" />アカウントを削除（退会）する</NuxtLink>
          </div>
        </AppCard>
      </template>

      <div v-else class="flex justify-center py-10"><span class="loading loading-spinner loading-lg text-primary" /></div>
      <LegalFooter />
    </main>
  </div>
</template>
