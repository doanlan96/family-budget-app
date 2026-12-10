<script setup lang="ts">
import { computed, ref } from 'vue'
import type { TrendSeries } from '@/components/charts/chartKit'
import DonutChart from '@/components/charts/DonutChart.vue'
import MonthBars from '@/components/charts/MonthBars.vue'
import TrendLine from '@/components/charts/TrendLine.vue'
import type { Category, Kind, Transaction } from '@/data/types'
import { categoryTotals, monthlyTotals, reportRange, trend } from '@/domain/reports'
import { PRESETS } from '@/theme/presets'
import { useThemeStore } from '@/theme/store'
import { SCHEME_MODES } from '@/theme/types'

const theme = useThemeStore()

const nf = new Intl.NumberFormat('vi-VN')
const formatValue = (n: number): string => `${nf.format(n)} ₫`
function formatAxis(n: number): string {
  const abs = Math.abs(n)
  if (abs >= 1e9) return `${+(n / 1e9).toFixed(1)}tỷ`
  if (abs >= 1e6) return `${+(n / 1e6).toFixed(1)}tr`.replace('.', ',')
  if (abs >= 1e3) return `${+(n / 1e3).toFixed(0)}k`
  return String(n)
}

const NAMES = [
  'Ăn uống',
  'Tiền nhà',
  'Đi lại',
  'Mua sắm gia đình',
  'Con cái',
  'Sức khoẻ',
  'Giải trí',
  'Quà tặng',
  'Học phí',
]
const cats: Category[] = NAMES.map((name, i) => ({
  id: `c${i}`,
  kind: 'expense',
  name,
  icon: 'x',
  color: (i % 10) + 1,
  sortOrder: i,
  hidden: false,
  updatedAt: '2026-01-01T00:00:00Z',
  deletedAt: null,
}))
cats.push({
  id: 'inc',
  kind: 'income',
  name: 'Lương',
  icon: 'x',
  color: 4,
  sortOrder: 99,
  hidden: false,
  updatedAt: '2026-01-01T00:00:00Z',
  deletedAt: null,
})

function row(
  i: number,
  kind: Kind,
  categoryId: string,
  amountVnd: number,
  month: string,
): Transaction {
  return {
    id: `t${i}`,
    kind,
    amountVnd,
    categoryId,
    occurredOn: `${month}-10`,
    note: '',
    createdBy: null,
    createdAt: '2026-01-01T00:00:00Z',
    recurringRuleId: null,
    recurringDate: null,
    updatedAt: '2026-01-01T00:00:00Z',
    deletedAt: null,
  }
}

const SCENARIOS = ['normal', 'empty', 'single', 'huge', 'flat'] as const
type Scenario = (typeof SCENARIOS)[number]
const scenario = ref<Scenario>('normal')
const count = ref(6)
const kind = ref<Kind>('expense')
const selected = ref<string | null>(null)
const selectedMonth = ref<string | null>(null)

const PRESET_FOR: Record<number, Parameters<typeof reportRange>[0]> = {
  1: 'this-month',
  3: 'last-3-months',
  6: 'last-6-months',
  12: 'this-year',
}
const range = computed(() => reportRange(PRESET_FOR[count.value] ?? 'last-6-months', '2026-12-09'))
const months = computed(() => range.value.months)

const txs = computed<Transaction[]>(() => {
  const out: Transaction[] = []
  let i = 0
  if (scenario.value === 'empty') return out
  months.value.forEach((m, mi) => {
    if (scenario.value === 'single') {
      if (mi === months.value.length - 1) out.push(row(i++, 'expense', 'c0', 450_000, m))
      return
    }
    if (scenario.value === 'flat') {
      out.push(row(i++, 'income', 'inc', 5_000_000, m), row(i++, 'expense', 'c1', 5_000_000, m))
      return
    }
    out.push(row(i++, 'income', 'inc', 18_000_000 + mi * 700_000, m))
    cats.slice(0, 9).forEach((c, ci) => {
      out.push(
        row(
          i++,
          'expense',
          c.id,
          Math.round((9 - ci) * 380_000 * (1 + ((mi * 7 + ci) % 5) / 10)),
          m,
        ),
      )
    })
    if (scenario.value === 'huge' && mi === 2) out.push(row(i++, 'expense', 'c1', 900_000_000, m))
  })
  return out
})

const donut = computed(() => categoryTotals(txs.value, cats, kind.value))
const monthly = computed(() => monthlyTotals(txs.value, months.value))
const series = computed<TrendSeries[]>(() => [
  { id: 'i', kind: 'income', values: monthly.value.map((m) => m.incomeVnd) },
  { id: 'e', kind: 'expense', values: monthly.value.map((m) => m.expenseVnd) },
])
const netSeries = computed<TrendSeries[]>(() => [
  { id: 'n', kind: 'net', values: trend(monthly.value, 'net').points.map((p) => p.value) },
])
const customHex = ref('#0b6b86')
</script>

<template>
  <main class="pv">
    <div class="pv__bar">
      <label>Preset
        <select :value="theme.preset" @change="theme.setPreset(($event.target as HTMLSelectElement).value as never)">
          <option v-for="p in PRESETS" :key="p.id" :value="p.id">{{ p.name }}</option>
          <option value="custom">Tuỳ chỉnh</option>
        </select>
      </label>
      <label>Scheme
        <select :value="theme.scheme" @change="theme.setScheme(($event.target as HTMLSelectElement).value as never)">
          <option v-for="s in SCHEME_MODES" :key="s" :value="s">{{ s }}</option>
        </select>
      </label>
      <label>Accent
        <input type="color" :value="customHex" @input="customHex = ($event.target as HTMLInputElement).value; theme.setCustomAccent(customHex)" />
      </label>
      <label>Data
        <select v-model="scenario"><option v-for="s in SCENARIOS" :key="s" :value="s">{{ s }}</option></select>
      </label>
      <label>Months
        <select v-model.number="count"><option :value="1">1</option><option :value="3">3</option><option :value="6">6</option><option :value="12">12</option></select>
      </label>
      <label>Kind
        <select v-model="kind"><option value="expense">expense</option><option value="income">income</option></select>
      </label>
    </div>

    <section class="card pv__card">
      <h2 class="pv__title">Theo danh mục</h2>
      <DonutChart v-model:selected="selected" :slices="donut.slices" :total="donut.totalVnd" :kind="kind" :format-value="formatValue" />
    </section>
    <section class="card pv__card">
      <h2 class="pv__title">Thu và chi theo tháng</h2>
      <MonthBars v-model:selected="selectedMonth" :months="monthly" :format-value="formatValue" :format-axis="formatAxis" />
    </section>
    <section class="card pv__card">
      <h2 class="pv__title">Xu hướng</h2>
      <TrendLine :months="months" :series="series" :format-value="formatValue" :format-axis="formatAxis" />
    </section>
    <section class="card pv__card">
      <h2 class="pv__title">Để dành (net, có thể âm)</h2>
      <TrendLine :months="months" :series="netSeries" :format-value="formatValue" :format-axis="formatAxis" />
    </section>
  </main>
</template>
