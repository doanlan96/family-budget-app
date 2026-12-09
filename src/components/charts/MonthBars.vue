<script setup lang="ts">
import { computed, nextTick, ref, useId } from 'vue'
import type { MonthTotals } from '@/domain/reports'
import {
  type ChartLabels,
  MIN_VISIBLE_BAR,
  type MoneyFormatter,
  mergeLabels,
  monthLong,
  monthShort,
  niceScale,
  tickLabelWidth,
} from './chartKit'
import { useElementWidth } from './useElementWidth'

const props = withDefaults(
  defineProps<{
    /** Output of `monthlyTotals()`: 1 to 12 months, oldest first, zero months included. */
    months: readonly MonthTotals[]
    /** Full amount formatter, e.g. `formatVnd`. */
    formatValue: MoneyFormatter
    /** Short formatter for the Y axis, e.g. `formatCompactVnd`. Falls back to `formatValue`. */
    formatAxis?: MoneyFormatter
    /** When false the bars are not focusable or clickable and the SVG is a plain `img`. */
    selectable?: boolean
    labels?: Partial<ChartLabels>
  }>(),
  { formatAxis: undefined, selectable: true, labels: undefined },
)

/** The highlighted month ('YYYY-MM'). Without a value the latest month is highlighted. */
const selected = defineModel<string | null>('selected', { default: null })

const root = ref<HTMLElement | null>(null)
const width = useElementWidth(root)
const uid = useId()
const hatchId = `${uid}-hatch`

const text = computed(() => mergeLabels(props.labels))
const axisFmt = computed<MoneyFormatter>(() => props.formatAxis ?? props.formatValue)

const HEIGHT = 196
const TOP = 12
const BASELINE = 164
const PLOT_H = BASELINE - TOP
const RIGHT = 6

const hasData = computed(() => props.months.some((m) => m.incomeVnd > 0 || m.expenseVnd > 0))

const scale = computed(() =>
  niceScale(0, Math.max(0, ...props.months.map((m) => Math.max(m.incomeVnd, m.expenseVnd)))),
)
const ticks = computed(() =>
  scale.value.ticks.map((value) => ({
    value,
    label: value === 0 ? '0' : axisFmt.value(value),
    y: BASELINE - (PLOT_H * value) / scale.value.max,
  })),
)
const left = computed(() => tickLabelWidth(ticks.value.map((t) => t.label)))
const groupWidth = computed(
  () => (width.value - left.value - RIGHT) / Math.max(1, props.months.length),
)
const barWidth = computed(() => Math.min(18, Math.max(4, (groupWidth.value - 8) / 2)))
const dense = computed(() => groupWidth.value < 28)
// Too narrow for every month label: keep every second one, counted back from the latest month.
const labelStep = computed(() => (groupWidth.value < 24 ? 2 : 1))

function barHeight(value: number): number {
  if (value <= 0) return 0
  return Math.max(MIN_VISIBLE_BAR, (PLOT_H * value) / scale.value.max)
}

const activeMonth = computed(() => {
  const m = props.months
  return m.find((x) => x.month === selected.value)?.month ?? m[m.length - 1]?.month ?? null
})
const active = computed(() => props.months.find((m) => m.month === activeMonth.value) ?? null)

const columns = computed(() =>
  props.months.map((m, i) => {
    const cx = left.value + groupWidth.value * i + groupWidth.value / 2
    const hi = barHeight(m.incomeVnd)
    const ho = barHeight(m.expenseVnd)
    return {
      m,
      x: left.value + groupWidth.value * i,
      cx,
      incomeX: cx - barWidth.value - 1,
      expenseX: cx + 1,
      incomeH: hi,
      expenseH: ho,
      incomeY: BASELINE - hi,
      expenseY: BASELINE - ho,
      short: monthShort(m.month),
      showLabel: (props.months.length - 1 - i) % labelStep.value === 0,
      label: text.value.barLabel(
        monthLong(m.month),
        props.formatValue(m.incomeVnd),
        props.formatValue(m.expenseVnd),
      ),
    }
  }),
)

const summary = computed(() => {
  const income = props.months.reduce((s, m) => s + m.incomeVnd, 0)
  const expense = props.months.reduce((s, m) => s + m.expenseVnd, 0)
  return text.value.barsTitle(
    props.months.length,
    props.formatValue(income),
    props.formatValue(expense),
  )
})

function choose(month: string): void {
  selected.value = month
}

const hits = ref<SVGGElement[]>([])
async function onKey(event: KeyboardEvent, index: number): Promise<void> {
  const last = props.months.length - 1
  let next = -1
  if (event.key === 'ArrowRight') next = Math.min(last, index + 1)
  else if (event.key === 'ArrowLeft') next = Math.max(0, index - 1)
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = last
  else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    const month = props.months[index]?.month
    if (month) choose(month)
    return
  }
  if (next < 0) return
  event.preventDefault()
  await nextTick()
  hits.value[next]?.focus()
}
</script>

<template>
  <div ref="root" class="month-bars">
    <template v-if="months.length > 0 && hasData">
      <ul class="chart-key" aria-hidden="true">
        <li class="chart-key__item"><i class="chart-key__sq chart-key__sq--income" />{{ text.income }}</li>
        <li class="chart-key__item"><i class="chart-key__sq chart-key__sq--expense" />{{ text.expense }}</li>
      </ul>
      <svg
        class="chart"
        :class="{ 'chart--dense': dense }"
        :viewBox="`0 0 ${width} ${HEIGHT}`"
        :width="width"
        :height="HEIGHT"
        :role="selectable ? 'group' : 'img'"
        :aria-label="summary"
        focusable="false"
      >
        <defs>
          <pattern
            :id="hatchId"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect class="chart__hatch" width="2.4" height="6" />
          </pattern>
        </defs>
        <g aria-hidden="true">
          <g v-for="tick in ticks" :key="tick.value">
            <line class="chart__grid" :x1="left" :x2="width - RIGHT" :y1="tick.y" :y2="tick.y" />
            <text class="chart__axis" :x="left - 6" :y="tick.y + 4" text-anchor="end">{{ tick.label }}</text>
          </g>
          <line class="chart__baseline" :x1="left" :x2="width - RIGHT" :y1="BASELINE" :y2="BASELINE" />
        </g>
        <g
          v-for="(col, i) in columns"
          :key="col.m.month"
          :ref="(el) => { if (el) hits[i] = el as SVGGElement }"
          class="barg"
          :class="{ 'is-sel': col.m.month === activeMonth, 'is-static': !selectable }"
          :role="selectable ? 'button' : undefined"
          :tabindex="selectable ? (col.m.month === activeMonth ? 0 : -1) : undefined"
          :aria-label="selectable ? col.label : undefined"
          :aria-pressed="selectable ? col.m.month === activeMonth : undefined"
          :aria-hidden="selectable ? undefined : 'true'"
          @click="selectable && choose(col.m.month)"
          @keydown="selectable && onKey($event, i)"
        >
          <rect class="hit" :x="col.x" :y="TOP - 4" :width="groupWidth" :height="HEIGHT - TOP + 4" rx="6" />
          <rect
            v-if="col.incomeH > 0"
            class="bar bar--income"
            :x="col.incomeX"
            :y="col.incomeY"
            :width="barWidth"
            :height="col.incomeH"
            :rx="Math.min(3, barWidth / 2)"
          />
          <rect
            v-if="col.expenseH > 0"
            class="bar bar--expense"
            :x="col.expenseX"
            :y="col.expenseY"
            :width="barWidth"
            :height="col.expenseH"
            :rx="Math.min(3, barWidth / 2)"
          />
          <rect
            v-if="col.expenseH > 0"
            class="bar bar--hatch"
            :x="col.expenseX"
            :y="col.expenseY"
            :width="barWidth"
            :height="col.expenseH"
            :rx="Math.min(3, barWidth / 2)"
            :fill="`url(#${hatchId})`"
          />
          <text v-if="col.showLabel" class="chart__axis chart__axis--m" :x="col.cx" :y="BASELINE + 18" text-anchor="middle">
            {{ col.short }}
          </text>
        </g>
      </svg>
      <p v-if="active" class="chart-readout" aria-live="polite">
        <strong>{{ monthLong(active.month) }}</strong>
        <span class="chart-readout__item chart-readout__item--income">
          {{ text.income }} <span class="money">+{{ formatValue(active.incomeVnd) }}</span>
        </span>
        <span class="chart-readout__item chart-readout__item--expense">
          {{ text.expense }} <span class="money">−{{ formatValue(active.expenseVnd) }}</span>
        </span>
      </p>
      <div class="chart-sr">
<table>
        <caption>{{ text.tableCaptionBars }}</caption>
        <thead>
          <tr>
            <th scope="col">{{ text.month }}</th>
            <th scope="col">{{ text.income }}</th>
            <th scope="col">{{ text.expense }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="m in months" :key="m.month">
            <th scope="row">{{ monthLong(m.month) }}</th>
            <td>{{ formatValue(m.incomeVnd) }}</td>
            <td>{{ formatValue(m.expenseVnd) }}</td>
          </tr>
        </tbody>
      </table>
</div>
    </template>
    <div v-else class="chart-empty">
      <p class="chart-empty__text" role="status">{{ text.emptyMonths }}</p>
    </div>
  </div>
</template>
