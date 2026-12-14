<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { balanceAmountTexts } from '@/components/ledger/amountFit'
import { toColorSlot } from '@/components/ledger/categoryIcons'
import FitAmount from '@/components/ledger/FitAmount.vue'
import { formatVnd } from '@/domain/money'
import type { OpeningBalance, SavingsGoalView } from '@/stores/savings'
import { formatDateWithYear } from './savingsCopy'

const props = defineProps<{
  total: number
  unallocated: number
  goals: readonly SavingsGoalView[]
  opening: OpeningBalance | null
}>()
const emit = defineEmits<{ editOpening: [] }>()

const totalTexts = computed(() => balanceAmountTexts(props.total))
const inGoals = computed(() => props.total - props.unallocated)
// Without anything in a goal, a negative total is just overspending, not over-allocation.
const isOver = computed(() => props.unallocated < 0 && inGoals.value > 0)

/** One strip for the whole amount: a slice per goal, the rest hatched. */
const slices = computed(() =>
  props.goals
    .filter((goal) => goal.balanceVnd > 0)
    .map((goal) => ({ id: goal.id, size: goal.balanceVnd, color: toColorSlot(goal.color) })),
)
const rest = computed(() => Math.max(0, props.unallocated))
const hasStrip = computed(() => slices.value.length > 0 || rest.value > 0)
</script>

<template>
  <section class="card savings-total" aria-labelledby="savings-total-label">
    <div class="savings-total__body">
      <h2 id="savings-total-label" class="savings-total__label">Tổng đang để dành</h2>
      <p class="savings-total__amount" :class="{ 'is-negative': total < 0 }">
        <FitAmount :full="totalTexts.full" :compact="totalTexts.compact" />
      </p>

      <div v-if="hasStrip" class="savings-split" aria-hidden="true">
        <span
          v-for="slice in slices"
          :key="slice.id"
          class="savings-split__part"
          :class="`cat-chip--c${slice.color}`"
          :style="{ '--w': slice.size }"
        />
        <span
          v-if="rest > 0"
          class="savings-split__part savings-split__part--free"
          :style="{ '--w': rest }"
        />
      </div>

      <dl class="savings-shares">
        <div>
          <dt>Trong các mục tiêu</dt>
          <dd class="money">{{ formatVnd(inGoals) }}</dd>
        </div>
        <div class="savings-shares__free" :class="{ 'is-over': isOver }">
          <dt>Chưa phân bổ</dt>
          <dd class="money">{{ formatVnd(unallocated) }}</dd>
        </div>
      </dl>

      <p v-if="isOver" class="savings-warn" role="status">
        <AppIcon name="alert" />
        <span>
          Các mục tiêu đang giữ vượt số tiền đang có
          <span class="money">{{ formatVnd(-unallocated) }}</span>. Nếu tiền đó đã được chi, hãy
          rút bớt khỏi một mục tiêu.
        </span>
      </p>
    </div>

    <button
      v-if="opening"
      type="button"
      class="cell savings-total__opening"
      aria-haspopup="dialog"
      @click="emit('editOpening')"
    >
      <span class="cell__body">
        <span class="cell__title">Số tiền ban đầu</span>
        <span class="cell__sub">
          <span class="money">{{ formatVnd(opening.amountVnd) }}</span> vào ngày
          {{ formatDateWithYear(opening.date) }}
        </span>
      </span>
      <AppIcon name="edit" class="cell__chev" />
    </button>
  </section>
</template>
