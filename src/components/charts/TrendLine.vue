<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  type ChartLabels,
  type MoneyFormatter,
  mergeLabels,
  monthLong,
  monthShort,
  niceScale,
  type TrendSeries,
  tickLabelWidth,
} from './chartKit'
import { spokenTrend } from './trendSummary'
import { useElementWidth } from './useElementWidth'

const props = withDefaults(
  defineProps<{
    /** 'YYYY-MM', oldest first (the same list you passed to `monthlyTotals`). */
    months: readonly string[]
    /** One entry per line to draw (income and expense, or a single net / expense series). */
    series: readonly TrendSeries[]
    /** Full amount formatter, e.g. `formatVnd`. */
    formatValue: MoneyFormatter
    /** Short formatter for the Y axis, e.g. `formatCompactVnd`. Falls back to `formatValue`. */
    formatAxis?: MoneyFormatter
    /** Master switch for the tinted areas (see `TrendSeries.area`). */
    area?: boolean
    labels?: Partial<ChartLabels>
  }>(),
  { formatAxis: undefined, area: true, labels: undefined },
)

const root = ref<HTMLElement | null>(null)
const width = useElementWidth(root)

const text = computed(() => mergeLabels(props.labels))
const axisFmt = computed<MoneyFormatter>(() => props.formatAxis ?? props.formatValue)

const HEIGHT = 184
const TOP = 12
const BASELINE = 148
const PLOT_H = BASELINE - TOP
const RIGHT = 6
const PAD = 10

const n = computed(() => props.months.length)
const hasData = computed(
  () => n.value > 0 && props.series.some((s) => s.values.some((v) => v !== 0)),
)

const scale = computed(() => {
  const all = props.series.flatMap((s) => s.values.slice(0, n.value))
  return niceScale(Math.min(0, ...all), Math.max(0, ...all))
})
const span = computed(() => scale.value.max - scale.value.min || 1)
function yOf(value: number): number {
  return BASELINE - (PLOT_H * (value - scale.value.min)) / span.value
}
const zeroY = computed(() => yOf(0))

const ticks = computed(() =>
  scale.value.ticks.map((value) => ({
    value,
    label: value === 0 ? '0' : axisFmt.value(value),
    y: yOf(value),
  })),
)
const left = computed(() => tickLabelWidth(ticks.value.map((t) => t.label)))
const innerLeft = computed(() => left.value + PAD)
const innerRight = computed(() => width.value - RIGHT - PAD)
function xOf(i: number): number {
  if (n.value <= 1) return (innerLeft.value + innerRight.value) / 2
  return innerLeft.value + ((innerRight.value - innerLeft.value) * i) / (n.value - 1)
}
const dense = computed(
  () => n.value > 1 && (innerRight.value - innerLeft.value) / (n.value - 1) < 28,
)

const labelStep = computed(() =>
  n.value > 1 && (innerRight.value - innerLeft.value) / (n.value - 1) < 24 ? 2 : 1,
)
// Too narrow for every month label: keep every second one, counted back from the latest month.
const monthLabels = computed(() =>
  props.months
    .map((m, i) => ({
      month: m,
      x: xOf(i),
      short: monthShort(m),
      show: (n.value - 1 - i) % labelStep.value === 0,
    }))
    .filter((m) => m.show),
)

function defaultLabel(kind: TrendSeries['kind']): string {
  return kind === 'income'
    ? text.value.income
    : kind === 'expense'
      ? text.value.expense
      : text.value.net
}

const lines = computed(() =>
  props.series.map((s) => {
    const pts = props.months.map((_, i) => ({
      x: xOf(i),
      y: yOf(s.values[i] ?? 0),
      value: s.values[i] ?? 0,
    }))
    const path = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
    const first = pts[0]
    const last = pts[pts.length - 1]
    const areaPath =
      first && last && pts.length > 1
        ? `${path} L${last.x.toFixed(1)} ${zeroY.value.toFixed(1)} L${first.x.toFixed(1)} ${zeroY.value.toFixed(1)} Z`
        : ''
    return {
      id: s.id,
      kind: s.kind,
      label: s.label ?? defaultLabel(s.kind),
      pts,
      path: pts.length > 1 ? path : '',
      areaPath,
      showArea: props.area && (s.area ?? props.series.length === 1),
    }
  }),
)

const summary = computed(() => {
  const parts = lines.value
    .map((l) => {
      const spoken = spokenTrend({
        label: l.label,
        months: props.months,
        values: l.pts.map((p) => p.value),
        formatValue: props.formatValue,
      })
      return spoken ? text.value.trendPart(spoken) : ''
    })
    .join(' ')
  return text.value.trendTitle(n.value, parts)
})
</script>

<template>
  <div ref="root" class="trend-line">
    <template v-if="hasData">
      <ul class="chart-key" aria-hidden="true">
        <li v-for="l in lines" :key="l.id" class="chart-key__item">
          <i class="chart-key__ln" :class="`chart-key__ln--${l.kind}`" />{{ l.label }}
        </li>
      </ul>
      <svg
        class="chart"
        :class="{ 'chart--dense': dense }"
        :viewBox="`0 0 ${width} ${HEIGHT}`"
        :width="width"
        :height="HEIGHT"
        role="img"
        :aria-label="summary"
        focusable="false"
      >
        <g v-for="tick in ticks" :key="tick.value">
          <line class="chart__grid" :x1="left" :x2="width - RIGHT" :y1="tick.y" :y2="tick.y" />
          <text class="chart__axis" :x="left - 6" :y="tick.y + 4" text-anchor="end">{{ tick.label }}</text>
        </g>
        <line class="chart__baseline" :x1="left" :x2="width - RIGHT" :y1="zeroY" :y2="zeroY" />
        <text
          v-for="m in monthLabels"
          :key="m.month"
          class="chart__axis chart__axis--m"
          :x="m.x"
          :y="BASELINE + 18"
          text-anchor="middle"
        >{{ m.short }}</text>
        <g v-for="l in lines" :key="l.id">
          <path v-if="l.showArea && l.areaPath" class="trend__area" :class="`trend__area--${l.kind}`" :d="l.areaPath" />
          <path v-if="l.path" class="trend" :class="`trend--${l.kind}`" :d="l.path" fill="none" />
          <template v-for="(p, i) in l.pts" :key="i">
            <circle v-if="l.kind === 'income'" class="mk mk--income" :cx="p.x" :cy="p.y" r="4" />
            <rect
              v-else-if="l.kind === 'expense'"
              class="mk mk--expense"
              :x="p.x - 3.5"
              :y="p.y - 3.5"
              width="7"
              height="7"
              rx="1.5"
            />
            <rect
              v-else
              class="mk mk--net"
              :x="p.x - 3.5"
              :y="p.y - 3.5"
              width="7"
              height="7"
              rx="1"
              :transform="`rotate(45 ${p.x} ${p.y})`"
            />
          </template>
        </g>
      </svg>
      <div class="chart-sr">
<table>
        <caption>{{ text.tableCaptionTrend }}</caption>
        <thead>
          <tr>
            <th scope="col">{{ text.month }}</th>
            <th v-for="l in lines" :key="l.id" scope="col">{{ l.label }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(m, i) in months" :key="m">
            <th scope="row">{{ monthLong(m) }}</th>
            <td v-for="l in lines" :key="l.id">{{ formatValue(l.pts[i]?.value ?? 0) }}</td>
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
