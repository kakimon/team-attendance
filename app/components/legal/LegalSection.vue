<script setup lang="ts">
defineProps<{ no?: string; title: string }>()
</script>

<template>
  <section class="space-y-2">
    <h2 class="flex items-baseline gap-2 text-base font-bold">
      <span v-if="no" class="shrink-0 text-primary">{{ no }}</span>{{ title }}
    </h2>
    <div class="legal-body space-y-2 text-sm leading-7 text-base-content/85"><slot /></div>
  </section>
</template>

<style scoped>
.legal-body :deep(ol) { list-style: decimal; padding-left: 1.4em; }
.legal-body :deep(ul) { list-style: disc; padding-left: 1.4em; }
.legal-body :deep(li) { margin: 0.15em 0; }
.legal-body :deep(a) { color: var(--color-primary); text-decoration: underline; text-underline-offset: 2px; }
.legal-body :deep(table) { width: 100%; font-size: 0.8125rem; border-collapse: collapse; }
.legal-body :deep(th), .legal-body :deep(td) { border: 1px solid var(--color-base-300); padding: 0.4em 0.5em; text-align: left; vertical-align: top; }
.legal-body :deep(th) { background: var(--color-base-200); font-weight: 700; }
</style>
