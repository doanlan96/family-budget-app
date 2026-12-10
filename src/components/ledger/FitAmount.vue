<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { pickAmountText } from './amountFit'

const props = defineProps<{
  /** `−45.000 ₫` */
  full: string
  /** `−45k`: shown only when the full text does not fit the room it has. */
  compact: string
}>()

const el = ref<HTMLElement | null>(null)
const shown = ref(props.full)
let observer: ResizeObserver | null = null
let run = 0

/**
 * Measures, never guesses: put the full text in, let the browser lay it out, and compare the
 * text's width with the box it must fit. The element's width cannot depend on which text it
 * shows (it is a block that takes the room its parent gives), so re-measuring is stable.
 */
async function measure(): Promise<void> {
  const node = el.value
  if (!node) return
  run += 1
  const mine = run
  shown.value = props.full
  await nextTick()
  if (mine !== run || !el.value) return
  const fullFits = el.value.scrollWidth <= el.value.clientWidth + 1
  shown.value = pickAmountText({ full: props.full, compact: props.compact }, fullFits)
}

onMounted(() => {
  measure()
  const parent = el.value?.parentElement
  if (parent && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(() => measure())
    observer.observe(parent)
  }
})
onBeforeUnmount(() => observer?.disconnect())
watch(() => [props.full, props.compact], measure)
</script>

<template>
  <span class="fit-amount money">
    <span ref="el" class="fit-amount__text" aria-hidden="true">{{ shown }}</span>
    <span class="sr-only">{{ full }}</span>
  </span>
</template>
