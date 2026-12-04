<script setup lang="ts">
// トップページ（未ログイン時）: header, main visual with app screens, usage numbers, features, roles,
// PRO (planned), how to start, footer. White base, navy text, blue accent. Only this page uses this look;
// the screens inside the app keep their own design.
// Login itself stays in pages/index.vue (Google login with the invitation / redirect kept).
import { CalendarCheck, Check, ExternalLink, Link, LogIn, Sparkles, UsersRound, HeartHandshake } from 'lucide-vue-next'
import type { DemoUser } from '~/plugins/data.client'
import type { ServiceStats } from '~/utils/types'
import type { InviteKind } from '~/utils/loginTarget'
import { formatCount, loadServiceStats } from '~/utils/serviceStats'
import { ROLE_ROWS, ROLES } from '~/utils/roleTable'

const props = defineProps<{
  invite: InviteKind
  inApp: 'line' | 'other' | null
  externalUrl: string
  error: string
  signingIn: boolean
  isDemo: boolean
  demoUsers: DemoUser[]
}>()
const emit = defineEmits<{ login: [intent: 'create' | null]; demo: [id: string] }>()

/** undefined = loading, null = not available (hidden). */
const stats = ref<ServiceStats | null | undefined>(undefined)
onMounted(async () => {
  let store: Storage | null = null
  try { store = window.localStorage } catch { /* blocked storage: no cache */ }
  stats.value = await loadServiceStats(() => useRepo().serviceStats(), store)
})
const STAT_ITEMS = [
  { key: 'users', label: '登録ユーザー', unit: '人' },
  { key: 'teams', label: '利用チーム', unit: 'チーム' },
  { key: 'answers', label: '出欠の回答', unit: '件' },
] as const

const NAV = [
  { id: 'features', label: '主な機能' },
  { id: 'pro', label: 'PRO（開発予定）' },
  { id: 'start', label: 'はじめ方' },
] as const

const FEATURES = [
  {
    icon: CalendarCheck, title: '予定の共有・出欠確認',
    text: '練習や試合の予定を登録すると、メンバー全員が同じ予定を確認できます。だれが出席・欠席・未定かは、予定ごとの画面と一覧表でひと目で分かります。',
  },
  {
    icon: UsersRound, title: 'チームでの利用',
    text: 'チームを作り、参加用のリンクを LINE などで送るだけでメンバーが集まります。予定の作成や管理は、オーナーと共同管理者が行えます。',
  },
  {
    icon: HeartHandshake, title: '家族の参加もかんたん',
    text: '保護者はお子さんを登録して、代わりに出欠を回答できます。家族招待のリンクで、もう一人の保護者も同じお子さんの出欠を回答できます。',
  },
]

// Planned only: no price, no start date. Ads are planned for the free version and not shown yet
// (ad network review pending); this page only describes the plan and loads no ad code.
const PRO_POINTS = [
  { title: '4チーム目以降の作成に対応予定', text: '無料版では、オーナーとして3チームまで作成・所有できます。' },
  { title: '広告なしで利用できる予定', text: 'PRO版では広告を表示しない方針です。' },
  { title: 'メンバー・保護者は引き続き無料', text: '料金がかかるのは、チームのオーナーだけの予定です。' },
]

const STEPS = [
  { title: 'Googleアカウントでログイン', text: 'アプリのインストールや会員登録のフォームは不要です。' },
  { title: 'チームを作成または参加', text: '代表・コーチはチームを作成。メンバーは届いた参加用リンクから参加します。' },
  { title: '予定を登録して出欠を集める', text: '予定を登録すると、メンバーがそれぞれ出欠を回答します。' },
]

const links = useLegalLinks()
/** Operator details are on the contact page (only when the legal pages are in this build). */
const operatorPage = links.find((l) => l.icon === 'contact')?.to ?? ''
const base = useRuntimeConfig().app.baseURL
const img = (f: string) => `${base}landing/${f}`

function scrollToId(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}
/** In-page links: scroll without changing the address (the router would otherwise handle the hash). */
function go(e: MouseEvent, id: string) {
  e.preventDefault()
  scrollToId(id)
}
function start(intent: 'create' | null = null) {
  if (props.isDemo) return scrollToId('demo-login')
  emit('login', intent)
}
</script>

<template>
  <div class="lp min-h-dvh">
    <!-- 1. Header -->
    <header class="lp-header sticky top-0 z-20 pt-[env(safe-area-inset-top)]">
      <div class="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
        <a href="#top" class="flex min-w-0 items-center gap-2 font-bold" @click="go($event, 'top')">
          <span class="lp-logo grid size-8 shrink-0 place-items-center rounded-lg text-white" aria-hidden="true"><UsersRound class="size-4.5" /></span>
          <span class="truncate text-[1.05rem]">みんなの出欠</span>
        </a>
        <nav aria-label="ページ内の案内" class="ml-auto hidden items-center gap-1 md:flex">
          <a v-for="n in NAV" :key="n.id" :href="`#${n.id}`" class="lp-navlink" @click="go($event, n.id)">{{ n.label }}</a>
        </nav>
        <button type="button" class="lp-btn lp-btn-outline ml-auto md:ml-2" :disabled="signingIn" @click="start()">
          <LogIn class="size-4" aria-hidden="true" />ログイン
        </button>
      </div>
      <nav aria-label="ページ内の案内（スマートフォン）" class="lp-subnav flex justify-center gap-1 px-2 pb-2 md:hidden">
        <a v-for="n in NAV" :key="n.id" :href="`#${n.id}`" class="lp-navlink text-[0.8125rem]" @click="go($event, n.id)">{{ n.label }}</a>
      </nav>
    </header>

    <main id="top">
      <!-- 2. Main visual -->
      <section class="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-14 pt-10 sm:px-6 md:grid-cols-[1fr_1.15fr] md:pb-20 md:pt-16">
        <div>
          <p class="lp-eyebrow">スポーツ少年団・サークル・地域活動に</p>
          <h1 class="mt-3 text-[1.9rem] font-bold leading-tight tracking-tight [word-break:keep-all] sm:text-[2.6rem]">
            <!-- 「チームの予定と出欠を、」 needs about 325px: under 360px it breaks after 「予定と」 (wider screens as before) -->
            チームの予定と<br class="min-[360px]:hidden">出欠を、<wbr>かんたんに。
          </h1>
          <p class="lp-muted mt-5 max-w-xl leading-relaxed">
            「みんなの出欠」は、チームの予定を共有して、メンバーや保護者の出欠をまとめて確認できるサービスです。基本機能を無料でご利用いただけます。
            LINE などで送ったリンクから参加でき、アプリのインストールは不要です。
          </p>

          <div v-if="inApp" role="alert" class="lp-alert mt-6">
            <p class="font-bold">ブラウザで開いてください</p>
            <p class="lp-muted mt-1 text-sm">LINE などのアプリ内ブラウザでは Google ログインができません。Safari / Chrome で開いてください。</p>
            <a v-if="inApp === 'line'" :href="externalUrl" class="lp-btn lp-btn-outline mt-3"><ExternalLink class="size-4" />ブラウザで開く</a>
            <p v-else class="mt-2 text-xs">右上のメニューから「ブラウザで開く」を選んでください。</p>
          </div>

          <div v-if="invite" role="status" class="lp-note mt-6 flex gap-3">
            <Link class="mt-0.5 size-5 shrink-0 text-[var(--lp-blue)]" aria-hidden="true" />
            <p class="text-sm">
              <span class="font-bold">{{ invite === 'family' ? '家族から招待されています' : 'チームに招待されています' }}</span><br>
              <span class="lp-muted">ログインすると、{{ invite === 'family' ? '招待の受け取り画面' : 'チームの参加画面' }}に進みます。</span>
            </p>
          </div>

          <div class="mt-7">
            <button type="button" class="lp-btn lp-btn-primary lp-btn-lg" :disabled="signingIn" @click="start()">
              {{ invite ? 'ログインして進む' : 'ログインしてはじめる' }}
            </button>
            <p class="lp-muted mt-3 text-xs">Google アカウントでログインします。一度ログインすれば、次回からはそのまま使えます。</p>
            <p v-if="error" role="alert" class="mt-2 text-sm font-bold text-[#c0262d]">{{ error }}</p>
          </div>
        </div>

        <figure aria-label="アプリの画面（ダミーデータ）">
          <div class="lp-visual">
          <div class="lp-pc">
            <div class="lp-pc-bar" aria-hidden="true"><span /><span /><span /></div>
            <img :src="img('app-pc.webp')" width="1280" height="650" alt="パソコンで見た出欠の一覧表の画面" fetchpriority="high" decoding="async" class="block h-auto w-full">
          </div>
          <div class="lp-phone">
            <img :src="img('app-phone.webp')" width="780" height="1560" alt="スマートフォンで見た予定ごとの出欠の画面" decoding="async" class="block h-auto w-full">
          </div>
          </div>
          <figcaption class="lp-muted mt-4 text-center text-xs">画面はイメージです（名前・予定はダミーデータ）</figcaption>
        </figure>
      </section>

      <div class="space-y-0">
        <!-- Demo (dev server only) -->
        <section v-if="isDemo" id="demo-login" class="mx-auto max-w-6xl px-4 pb-10 sm:px-6">
          <div class="lp-card">
            <h2 class="font-bold">デモユーザーで試す</h2>
            <div class="mt-3 grid gap-2 sm:grid-cols-3">
              <button v-for="u in demoUsers" :key="u.id" type="button" class="lp-btn lp-btn-outline justify-start" @click="emit('demo', u.id)">{{ u.name }}</button>
            </div>
          </div>
        </section>

        <!-- Usage numbers (kept from the previous top page) -->
        <section v-if="stats !== null" aria-labelledby="stats-title" class="lp-band">
          <div class="mx-auto max-w-6xl px-4 py-10 sm:px-6">
            <h2 id="stats-title" class="lp-muted text-center text-sm font-bold">利用状況</h2>
            <dl class="mx-auto mt-4 grid max-w-3xl grid-cols-3 gap-3 text-center">
              <div v-for="s in STAT_ITEMS" :key="s.key" class="min-w-0">
                <dt class="lp-muted text-xs sm:text-sm">{{ s.label }}</dt>
                <dd class="mt-1">
                  <span v-if="stats === undefined" class="skeleton mx-auto block h-9 w-16" aria-label="読み込み中" />
                  <template v-else>
                    <span class="text-2xl font-bold tabular-nums text-[var(--lp-blue)] sm:text-4xl">{{ formatCount(stats[s.key]) }}</span>
                    <span class="lp-muted ml-0.5 text-xs">{{ s.unit }}</span>
                  </template>
                </dd>
              </div>
            </dl>
          </div>
        </section>

        <!-- 3. Main features -->
        <section id="features" aria-labelledby="features-title" class="lp-section">
          <div class="mx-auto max-w-6xl px-4 sm:px-6">
            <p class="lp-eyebrow text-center">FEATURES</p>
            <h2 id="features-title" class="lp-h2 text-center">主な機能</h2>
            <ul class="mt-10 grid gap-5 md:grid-cols-3">
              <li v-for="(f, i) in FEATURES" :key="f.title" class="lp-card">
                <div class="flex items-center gap-3">
                  <span class="lp-icon"><component :is="f.icon" class="size-5" aria-hidden="true" /></span>
                  <span class="lp-num">0{{ i + 1 }}</span>
                </div>
                <h3 class="mt-4 text-lg font-bold">{{ f.title }}</h3>
                <p class="lp-muted mt-2 text-sm leading-relaxed">{{ f.text }}</p>
              </li>
            </ul>
          </div>
        </section>

        <!-- 3b. Who can do what -->
        <section id="roles" aria-labelledby="roles-title" class="lp-section lp-roles">
          <div class="mx-auto max-w-3xl px-4 sm:px-6">
            <p class="lp-eyebrow text-center">ROLES</p>
            <h2 id="roles-title" class="lp-h2 text-center">役割ごとにできること</h2>
            <p class="lp-muted mt-3 text-center text-sm">チームの運営を、みんなで分担できます。</p>
            <dl class="mt-8 grid gap-2 sm:grid-cols-3 sm:gap-3">
              <div v-for="r in ROLES" :key="r.key" class="lp-role">
                <dt class="text-sm font-bold">{{ r.label }}</dt>
                <dd class="lp-muted text-xs leading-relaxed">{{ r.text }}</dd>
              </div>
            </dl>
            <div class="lp-table-wrap mt-5">
              <table class="lp-table">
                <caption class="sr-only">役割ごとにできること（○はできる、－はできない）</caption>
                <colgroup><col><col class="lp-col-role"><col class="lp-col-role"><col class="lp-col-role"></colgroup>
                <thead>
                  <tr>
                    <th scope="col" class="text-left">機能</th>
                    <th v-for="r in ROLES" :key="r.key" scope="col"><template v-for="(part, j) in r.head" :key="j"><wbr v-if="j">{{ part }}</template></th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in ROLE_ROWS" :key="row.label">
                    <th scope="row" class="text-left"><template v-for="(part, j) in row.label.split('・')" :key="j"><template v-if="j">・<wbr></template>{{ part }}</template><span v-if="row.note" aria-hidden="true">&#x2060;※</span></th>
                    <td v-for="(ok, i) in row.can" :key="ROLES[i].key">
                      <span v-if="ok" class="lp-yes"><Check class="size-3.5" aria-hidden="true" /><span class="sr-only">できる</span></span>
                      <span v-else class="lp-no"><span aria-hidden="true">－</span><span class="sr-only">できない</span></span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <ul class="lp-muted mt-4 space-y-1 text-xs leading-relaxed">
              <li>オーナーは1チームにつき1人、共同管理者は最大3人まで設定できます。</li>
              <li>※ 出欠を回答できるのは、本人と、自分が回答する人として登録した家族（お子さんなど）の分です。オーナー・共同管理者も、ほかの人の出欠は変更できません。</li>
            </ul>
          </div>
        </section>

        <!-- 4. PRO (planned; no price or start date) -->
        <section id="pro" aria-labelledby="pro-title" class="lp-section lp-band">
          <div class="mx-auto max-w-6xl px-4 sm:px-6">
            <div class="lp-card lp-pro mx-auto max-w-4xl text-center">
              <span class="lp-badge"><Sparkles class="size-3.5" aria-hidden="true" />COMING SOON</span>
              <h2 id="pro-title" class="lp-h2 mt-4">みんなの出欠 PRO</h2>
              <p class="mx-auto mt-3 max-w-xl text-base font-bold leading-relaxed [word-break:keep-all]">もっと多くのチームを、<wbr>広告なしで快適に。</p>
              <ol class="mt-7 grid gap-3 text-left sm:grid-cols-3">
                <li v-for="(p, i) in PRO_POINTS" :key="p.title" class="lp-pro-item">
                  <span class="lp-check" aria-hidden="true">{{ i + 1 }}</span>
                  <div class="min-w-0">
                    <p class="text-sm font-bold leading-snug">{{ p.title }}</p>
                    <p class="lp-muted mt-1 text-xs leading-relaxed">{{ p.text }}</p>
                  </div>
                </li>
              </ol>
              <p class="lp-muted mt-6 text-xs">PRO版は開発予定です。機能・提供時期は変更になる場合があります。</p>
            </div>
          </div>
        </section>

        <!-- 5. How to start -->
        <section id="start" aria-labelledby="start-title" class="lp-section">
          <div class="mx-auto max-w-6xl px-4 sm:px-6">
            <p class="lp-eyebrow text-center">HOW TO START</p>
            <h2 id="start-title" class="lp-h2 text-center">はじめ方</h2>
            <ol class="mt-10 grid gap-5 md:grid-cols-3">
              <li v-for="(s, i) in STEPS" :key="s.title" class="lp-card">
                <span class="lp-step">STEP {{ i + 1 }}</span>
                <h3 class="mt-3 text-lg font-bold">{{ s.title }}</h3>
                <p class="lp-muted mt-2 text-sm leading-relaxed">{{ s.text }}</p>
              </li>
            </ol>
            <div class="mt-10 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
              <button type="button" class="lp-btn lp-btn-primary lp-btn-lg w-full sm:w-auto" :disabled="signingIn" @click="start()">
                {{ invite ? 'ログインして進む' : 'ログインしてはじめる' }}
              </button>
              <NuxtLink v-if="isDemo" to="/teams/new" class="lp-btn lp-btn-outline lp-btn-lg w-full sm:w-auto">チームを作る</NuxtLink>
              <button v-else type="button" class="lp-btn lp-btn-outline lp-btn-lg w-full sm:w-auto" :disabled="signingIn"
                aria-label="Google でログインしてチームを作る" @click="start('create')">チームを作る</button>
            </div>
            <p class="lp-muted mt-4 text-center text-sm">招待された方は、LINE などで届いたリンクを開いてログインするだけで参加できます。</p>
          </div>
        </section>
      </div>
    </main>

    <!-- 6. Footer -->
    <footer class="lp-footer">
      <div class="mx-auto flex max-w-6xl flex-col items-center gap-3 px-4 py-8 text-sm sm:px-6">
        <nav aria-label="使い方・規約・お問い合わせ" class="flex flex-wrap justify-center gap-x-5 gap-y-2">
          <NuxtLink to="/help">使い方</NuxtLink>
          <NuxtLink v-for="l in links" :key="l.to" :to="l.to">{{ l.label }}</NuxtLink>
          <a v-if="!links.length" :href="CONTACT_FORM_URL" target="_blank" rel="noopener noreferrer">お問い合わせ</a>
          <NuxtLink v-if="operatorPage" :to="operatorPage" aria-label="運営者情報（お問い合わせページ）">運営者情報</NuxtLink>
        </nav>
        <p class="lp-muted text-xs">運営：{{ OPERATOR_NAME }}</p>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.lp {
  --lp-navy: #13254b;
  --lp-blue: #2563eb;
  --lp-blue-soft: #eaf1ff;
  --lp-line: #e4e9f2;
  --lp-muted: #55627d;
  background: #ffffff;
  color: var(--lp-navy);
}
.lp-muted { color: var(--lp-muted); }
.lp-header { background: rgb(255 255 255 / 0.92); backdrop-filter: blur(8px); border-bottom: 1px solid var(--lp-line); }
.lp-logo { background: var(--lp-blue); }
.lp-navlink { border-radius: 0.5rem; padding: 0.45rem 0.7rem; font-size: 0.875rem; font-weight: 600; color: var(--lp-navy); }
.lp-navlink:hover { background: var(--lp-blue-soft); color: var(--lp-blue); }
/* 320px phones: the three links fit on one line without breaking inside a word. */
@media (max-width: 359px) { .lp-subnav .lp-navlink { padding: 0.45rem 0.45rem; white-space: nowrap; } }
.lp-eyebrow { font-size: 0.8125rem; font-weight: 700; letter-spacing: 0.06em; color: var(--lp-blue); }
.lp-h2 { margin-top: 0.4rem; font-size: 1.6rem; font-weight: 700; line-height: 1.3; }
@media (min-width: 640px) { .lp-h2 { font-size: 1.9rem; } }
.lp-section { padding: 4.5rem 0; }
/* In-page links: keep the heading clear of the sticky header (taller on phones: second nav row). */
.lp section[id] { scroll-margin-top: 6.5rem; }
@media (min-width: 768px) { .lp section[id] { scroll-margin-top: 4rem; } }
.lp-band { background: #f7f9fc; }
.lp-card { border: 1px solid var(--lp-line); border-radius: 1rem; background: #fff; padding: 1.5rem; }
.lp-icon { display: grid; place-items: center; width: 2.75rem; height: 2.75rem; border-radius: 0.75rem; background: var(--lp-blue-soft); color: var(--lp-blue); }
.lp-num { font-size: 0.8125rem; font-weight: 700; color: #9aa6bf; letter-spacing: 0.05em; }
.lp-step { display: inline-block; border-radius: 999px; background: var(--lp-blue-soft); color: var(--lp-blue); padding: 0.2rem 0.7rem; font-size: 0.75rem; font-weight: 700; letter-spacing: 0.05em; }
.lp-badge { display: inline-flex; align-items: center; gap: 0.35rem; border-radius: 999px; background: var(--lp-navy); color: #fff; padding: 0.3rem 0.85rem; font-size: 0.75rem; font-weight: 700; letter-spacing: 0.08em; }
.lp-pro { padding: 2.5rem 1.5rem; }
.lp-check { display: grid; place-items: center; flex-shrink: 0; width: 1.5rem; height: 1.5rem; border-radius: 999px; background: var(--lp-blue); color: #fff; font-size: 0.75rem; font-weight: 700; }
.lp-pro-item { display: flex; gap: 0.75rem; align-items: flex-start; border: 1px solid var(--lp-line); border-radius: 0.75rem; background: #f9fbfe; padding: 1rem; }
@media (min-width: 640px) { .lp-pro-item { flex-direction: column; gap: 0.6rem; } }
.lp-alert { border: 1px solid #f3d29a; background: #fff9ec; border-radius: 0.75rem; padding: 1rem; }
.lp-note { border: 1px solid var(--lp-line); border-left: 4px solid var(--lp-blue); background: #fff; border-radius: 0.75rem; padding: 1rem; }

/* Roles table: fits a 320px screen without scrolling (fixed role columns, the function name wraps). */
.lp-roles { padding-top: 0; }
.lp-role { border: 1px solid var(--lp-line); border-radius: 0.75rem; background: #fff; padding: 0.7rem 0.9rem; }
.lp-table-wrap { overflow: hidden; border: 1px solid var(--lp-line); border-radius: 0.75rem; background: #fff; }
.lp-table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 0.8125rem; }
.lp-col-role { width: 3.9rem; }
@media (min-width: 640px) { .lp-table { font-size: 0.875rem; } .lp-col-role { width: 7rem; } }
.lp-table th, .lp-table td { padding: 0.65rem 0.3rem; text-align: center; vertical-align: middle; }
/* Lines break only at 「・」 and between 共同 / 管理者 (never inside a word); anywhere only as a last resort. */
.lp-table th { word-break: keep-all; overflow-wrap: anywhere; }
.lp-table th[scope='row'], .lp-table thead th:first-child { padding-left: 0.9rem; text-align: left; font-weight: 600; line-height: 1.45; }
.lp-table thead th { background: #f7f9fc; color: var(--lp-navy); font-size: 0.75rem; font-weight: 700; line-height: 1.3; }
@media (min-width: 640px) { .lp-table thead th { font-size: 0.8125rem; } }
.lp-table tbody tr { border-top: 1px solid var(--lp-line); }
.lp-yes { display: inline-grid; place-items: center; width: 1.4rem; height: 1.4rem; border-radius: 999px; background: var(--lp-blue-soft); color: var(--lp-blue); }
.lp-no { color: #9aa6bf; font-weight: 700; }
/* Very small phones (320px): a little more room for the function names. */
@media (max-width: 359px) { .lp-col-role { width: 3.4rem; } .lp-table thead th { font-size: 0.6875rem; } }

.lp-btn { display: inline-flex; align-items: center; justify-content: center; gap: 0.4rem; min-height: 2.75rem; border-radius: 0.6rem; padding: 0 1.1rem; font-size: 0.9375rem; font-weight: 700; transition: background-color 0.15s, color 0.15s; }
.lp-btn:disabled { opacity: 0.55; cursor: not-allowed; }
.lp-btn-lg { min-height: 3.25rem; padding: 0 2rem; font-size: 1rem; }
.lp-btn-primary { background: var(--lp-blue); color: #fff; }
.lp-btn-primary:hover:not(:disabled) { background: #1d4fd0; }
.lp-btn-outline { border: 1px solid #c9d3e6; background: #fff; color: var(--lp-navy); }
.lp-btn-outline:hover:not(:disabled) { border-color: var(--lp-blue); color: var(--lp-blue); }

.lp-visual { position: relative; padding-right: 9%; padding-bottom: 16%; }
.lp-pc { overflow: hidden; border: 1px solid var(--lp-line); border-radius: 0.75rem; background: #fff; box-shadow: 0 20px 45px -24px rgb(19 37 75 / 0.35); }
.lp-pc-bar { display: flex; gap: 0.35rem; padding: 0.55rem 0.7rem; border-bottom: 1px solid var(--lp-line); background: #f7f9fc; }
.lp-pc-bar span { width: 0.55rem; height: 0.55rem; border-radius: 999px; background: #d5dcea; }
.lp-phone { position: absolute; right: 0; bottom: 0; width: 30%; overflow: hidden; border: 5px solid var(--lp-navy); border-radius: 1.4rem; background: #fff; box-shadow: 0 18px 40px -18px rgb(19 37 75 / 0.45); }

.lp-footer { border-top: 1px solid var(--lp-line); background: #fff; }
.lp-footer a { color: var(--lp-navy); }
.lp-footer a:hover { color: var(--lp-blue); text-decoration: underline; text-underline-offset: 2px; }
</style>
