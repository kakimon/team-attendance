<script setup lang="ts">
// Layout for /terms, /privacy, /contact. Readable without login.
import { FilePenLine } from 'lucide-vue-next'
const props = defineProps<{ title: string; draft?: boolean; enacted?: string }>()
useHead({ title: `${props.title}｜${SERVICE_NAME}` })
</script>

<template>
  <div>
    <AppHeader :title="title" :subtitle="SERVICE_NAME" back="/" />
    <main class="mx-auto max-w-3xl space-y-4 px-4 py-5 md:px-6">
      <div v-if="draft" role="note" class="flex gap-3 rounded-box border border-warning/50 bg-[#fff7e6] p-4 text-sm">
        <FilePenLine class="mt-0.5 size-5 shrink-0 text-warning" />
        <div>
          <p class="font-bold">この文書は公開前の確認中です</p>
          <p class="mt-1 text-base-content/75">運営者の最終承認の後に公開し、制定日を記載します。</p>
        </div>
      </div>
      <article class="space-y-6 rounded-box bg-base-100 p-5 shadow-soft md:p-7">
        <p v-if="enacted" class="text-xs text-base-content/55">制定日：{{ enacted }}</p>
        <slot />
      </article>
      <LegalFooter />
    </main>
  </div>
</template>
