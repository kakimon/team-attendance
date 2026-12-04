<script setup lang="ts">
// Confirmation sheet for destructive actions (bottom sheet on phones, centered on PC).
import { Info, TriangleAlert } from 'lucide-vue-next'
// confirmDisabled: the action is not possible right now (the slot explains why); cancel stays available.
// tone 'neutral': a non-destructive change (e.g. appointing a co-admin); default 'danger'.
const props = defineProps<{ open: boolean; title: string; confirmLabel: string; busy?: boolean; confirmDisabled?: boolean; tone?: 'danger' | 'neutral' }>()
const emit = defineEmits<{ confirm: []; cancel: [] }>()
const dlg = ref<HTMLDialogElement | null>(null)
watch(() => props.open, (v) => (v ? dlg.value?.showModal() : dlg.value?.close()))
</script>

<template>
  <dialog ref="dlg" class="modal modal-bottom sm:modal-middle" @close="emit('cancel')">
    <div class="modal-box space-y-4 rounded-t-3xl sm:rounded-box">
      <div class="flex items-start gap-3">
        <span v-if="tone === 'neutral'" class="grid size-10 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary"><Info class="size-5" /></span>
        <span v-else class="grid size-10 shrink-0 place-items-center rounded-2xl bg-error/10 text-error"><TriangleAlert class="size-5" /></span>
        <div class="space-y-1">
          <h3 class="font-bold">{{ title }}</h3>
          <div class="text-sm text-base-content/70"><slot /></div>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-2">
        <button type="button" class="btn border-base-300 bg-base-100" :disabled="busy" @click="emit('cancel')">やめる</button>
        <button type="button" class="btn text-white" :class="tone === 'neutral' ? 'btn-primary' : 'btn-error'" :disabled="busy || confirmDisabled" @click="emit('confirm')">
          <span v-if="busy" class="loading loading-spinner loading-sm" aria-hidden="true" />{{ confirmLabel }}
        </button>
      </div>
    </div>
    <form method="dialog" class="modal-backdrop"><button aria-label="閉じる">close</button></form>
  </dialog>
</template>
