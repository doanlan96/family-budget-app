<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { ICONS, type IconName } from '@/components/icons'
import type { CategorySlice } from '@/domain/reports'
import { type ChartLabels, type MoneyFormatter, mergeLabels } from './chartKit'

const props = withDefaults(
  defineProps<{
    /** Output of `categoryTotals().slices`: largest first, shares already sum to 100. */
    slices: readonly CategorySlice[]
    /** Output of `categoryTotals().totalVnd`. */
    total: number
    /** Decides the centre caption and the empty text. */
    kind?: 'expense' | 'income'
    /** Full amount formatter, e.g. `formatVnd`. */
    formatValue: MoneyFormatter
    labels?: Partial<ChartLabels>
  }>(),
  { kind: 'expense', labels: undefined },
)

/** Key of the highlighted slice (two-way, optional: the chart keeps its own state otherwise). */
const selected = defineModel<string | null>('selected', { default: null })

const text = computed(() => mergeLabels(props.labels))

const CX = 90
const CY = 90
const RADIUS = 66
const STROKE = 24
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
const GAP = 3

const hasData = computed(() => props.slices.length > 0 && props.total > 0)

type Arc = { slice: CategorySlice; dash: number; rest: number; offset: number; color: number }

const arcs = computed<Arc[]>(() => {
  const gap = props.slices.length > 1 ? GAP : 0
  let offset = 0
  return props.slices.map((slice) => {
    const len = (CIRCUMFERENCE * slice.amountVnd) / props.total
    const dash = Math.max(len - gap, 0.5)
    const arc = {
      slice,
      dash,
      rest: CIRCUMFERENCE - dash,
      offset: -offset,
      color: clampSlot(slice.color),
    }
    offset += len
    return arc
  })
})

const active = computed(() => props.slices.find((s) => s.key === selected.value) ?? null)

function clampSlot(n: number): number {
  return Math.min(10, Math.max(1, Math.round(n) || 10))
}

function iconOf(slice: CategorySlice): IconName | null {
  return slice.icon in ICONS ? (slice.icon as IconName) : null
}

function toggle(key: string): void {
  selected.value = selected.value === key ? null : key
}

function fmt(n: number): string {
  return props.formatValue(n)
}

// Centre text: the tapped slice, or the total. The amount shrinks to fit the hole (~108 units).
function ellipsize(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s
}
const centerCaption = computed(() =>
  active.value
    ? ellipsize(active.value.name, 16)
    : props.kind === 'income'
      ? text.value.totalIncome
      : text.value.totalExpense,
)
const centerAmount = computed(() => fmt(active.value ? active.value.amountVnd : props.total))
const centerSub = computed(() => (active.value ? `${active.value.sharePct}%` : ''))
const centerSize = computed(() => {
  const chars = Math.max(centerAmount.value.length, 1)
  return Math.max(10, Math.min(16, Math.floor(100 / (chars * 0.58))))
})

const summary = computed(() => {
  const parts = props.slices.map((s) => `${s.name} ${s.sharePct}%, ${fmt(s.amountVnd)}`).join('; ')
  return text.value.donutTitle(props.kind, fmt(props.total), parts ? `${parts}.` : '')
})
const emptyText = computed(() =>
  props.kind === 'income' ? text.value.emptyIncome : text.value.emptyExpense,
)
</script>

<template>
  <div class="donut-chart">
    <template v-if="hasData">
      <div class="donut-wrap">
        <svg class="donut" viewBox="0 0 180 180" role="img" :aria-label="summary" focusable="false">
          <circle
            class="donut__track"
            :cx="CX"
            :cy="CY"
            :r="RADIUS"
            fill="none"
            :stroke-width="STROKE"
          />
          <circle
            v-for="arc in arcs"
            :key="arc.slice.key"
            class="donut__seg"
            :class="[
              `chart-cat-${arc.color}`,
              { 'is-sel': arc.slice.key === selected, 'is-dim': selected !== null && arc.slice.key !== selected },
            ]"
            :cx="CX"
            :cy="CY"
            :r="RADIUS"
            fill="none"
            :stroke-width="STROKE"
            :stroke-dasharray="`${arc.dash.toFixed(2)} ${arc.rest.toFixed(2)}`"
            :stroke-dashoffset="arc.offset.toFixed(2)"
            :transform="`rotate(-90 ${CX} ${CY})`"
            @click="toggle(arc.slice.key)"
          />
          <text class="donut__t1" :x="CX" :y="active ? 80 : 84">{{ centerCaption }}</text>
          <text
            class="donut__t2 money"
            :x="CX"
            :y="active ? 100 : 104"
            :font-size="centerSize"
          >{{ centerAmount }}</text>
          <text v-if="centerSub" class="donut__t3" :x="CX" y="119">{{ centerSub }}</text>
        </svg>
      </div>
      <ul class="legend" :aria-label="text.legendLabel">
        <li v-for="arc in arcs" :key="arc.slice.key">
          <button
            type="button"
            class="legend__row"
            :class="{ 'is-sel': arc.slice.key === selected }"
            :aria-pressed="arc.slice.key === selected"
            @click="toggle(arc.slice.key)"
          >
            <span class="legend__chip" :class="`chart-cat-${arc.color}`" aria-hidden="true">
              <AppIcon v-if="iconOf(arc.slice)" :name="iconOf(arc.slice) as IconName" />
            </span>
            <span class="legend__name">{{ arc.slice.name }}</span>
            <span class="legend__pct money">{{ arc.slice.sharePct }}%</span>
            <span class="legend__amt money">{{ fmt(arc.slice.amountVnd) }}</span>
          </button>
        </li>
      </ul>
    </template>
    <div v-else class="chart-empty">
      <svg class="donut donut--empty" viewBox="0 0 180 180" aria-hidden="true" focusable="false">
        <circle
          class="donut__track"
          :cx="CX"
          :cy="CY"
          :r="RADIUS"
          fill="none"
          :stroke-width="STROKE"
        />
      </svg>
      <p class="chart-empty__text" role="status">{{ emptyText }}</p>
    </div>
  </div>
</template>
