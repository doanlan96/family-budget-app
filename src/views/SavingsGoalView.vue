<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import AuthorAvatar from '@/components/ledger/AuthorAvatar.vue'
import { balanceAmountTexts, signedAmountTexts } from '@/components/ledger/amountFit'
import { authorInfo } from '@/components/ledger/author'
import CategoryChip from '@/components/ledger/CategoryChip.vue'
import ConfirmDialog from '@/components/ledger/ConfirmDialog.vue'
import EmptyState from '@/components/ledger/EmptyState.vue'
import { describeError } from '@/components/ledger/errors'
import FitAmount from '@/components/ledger/FitAmount.vue'
import LedgerScreen from '@/components/ledger/LedgerScreen.vue'
import { nextPopState } from '@/components/ledger/overlayNav'
import ToastHost from '@/components/ledger/ToastHost.vue'
import { showToast } from '@/components/ledger/useToast'
import GoalProgress from '@/components/savings/GoalProgress.vue'
import MoveSheet from '@/components/savings/MoveSheet.vue'
import {
  formatDateWithYear,
  progressPercent,
  remainingText,
} from '@/components/savings/savingsCopy'
import { useSavingsScreen } from '@/components/savings/useSavingsScreen'
import { useBackNavigation } from '@/composables/useBackNavigation'
import type { IsoDate, SavingsEntry } from '@/data/types'
import { formatDayLabel } from '@/domain/dates'
import { formatVnd } from '@/domain/money'

const route = useRoute()
const goBack = useBackNavigation('/savings')
const { savings, isFailed, retry, todayDate } = useSavingsScreen()

const id = computed(() => String(route.params.id ?? ''))
const goal = computed(() => savings.goals.find((row) => row.id === id.value) ?? null)
const balance = computed(() => balanceAmountTexts(goal.value?.balanceVnd ?? 0))
const isNegative = computed(() => (goal.value?.balanceVnd ?? 0) < 0)
const isOverdue = computed(
  () =>
    goal.value?.targetDate != null &&
    goal.value.targetDate < todayDate() &&
    goal.value.balanceVnd < goal.value.targetVnd,
)

const history = computed(() =>
  savings.entriesOf(id.value).map((entry) => {
    const isDeposit = entry.amountVnd > 0
    const size = Math.abs(entry.amountVnd)
    return {
      entry,
      isDeposit,
      label: isDeposit ? 'Gửi vào' : 'Rút ra',
      date: formatDayLabel(entry.occurredOn, todayDate()),
      // The same signs as income and expense, though a move is neither.
      amount: signedAmountTexts(isDeposit ? 'income' : 'expense', size).full,
      size: formatVnd(size),
      author: authorInfo(entry.createdBy).name,
    }
  }),
)

const isSheetOpen = ref(false)
const direction = ref<'deposit' | 'withdraw'>('deposit')
const sheetToday = ref<IsoDate>('')

function openSheet(next: 'deposit' | 'withdraw'): void {
  direction.value = next
  sheetToday.value = todayDate()
  isSheetOpen.value = true
}

function showFailure(prefix: string, cause: unknown): void {
  showToast(`${prefix} ${describeError(cause).message}`, { kind: 'error' })
  savings.clearError()
}

function undoAction(restore: () => Promise<void>) {
  return {
    label: 'Hoàn tác',
    run: async () => {
      try {
        await restore()
        showToast('Đã hoàn tác')
      } catch (cause) {
        showFailure('Chưa hoàn tác được.', cause)
      }
    },
  }
}

const isRemoving = ref(false)

async function removeEntry(entry: SavingsEntry): Promise<void> {
  if (isRemoving.value) return
  isRemoving.value = true
  try {
    await savings.removeEntry(entry.id)
    showToast('Đã xoá khỏi lịch sử', {
      action: undoAction(() => savings.restoreEntry(entry.id)),
    })
  } catch (cause) {
    // Refused when the deposit has already been withdrawn.
    showFailure('Chưa xoá được.', cause)
  } finally {
    isRemoving.value = false
  }
}

const isDeleteOpen = ref(false)
/** Keeps "not found" from flashing between the delete and leaving the screen. */
const isLeaving = ref(false)

async function removeGoal(): Promise<void> {
  const row = goal.value
  if (!row) return
  const overlayClosed = nextPopState()
  isLeaving.value = true
  try {
    await savings.deleteGoal(row.id)
    await overlayClosed
    showToast(`Đã xoá mục tiêu ${row.name}`, {
      action: undoAction(() => savings.restoreGoal(row.id)),
    })
    goBack()
  } catch (cause) {
    isLeaving.value = false
    showFailure('Chưa xoá được.', cause)
  }
}
</script>

<template>
  <LedgerScreen title="Mục tiêu" back-to="/savings">
    <EmptyState v-if="isFailed" title="Chưa xem được mục tiêu" :text="savings.error ?? ''">
      <button type="button" class="btn btn--primary" @click="retry">
        <AppIcon name="sync" />
        Thử lại
      </button>
    </EmptyState>

    <div v-else-if="!savings.ready" class="savings-skeleton" aria-busy="true" aria-label="Đang tải">
      <span class="skel skel--hero" />
      <div class="card savings-skeleton__card">
        <span class="skel skel--big" />
        <span class="skel skel--bar" />
      </div>
    </div>

    <template v-else-if="goal">
      <p v-if="savings.error" class="ledger-alert" role="alert">
        <AppIcon name="alert" />
        <span class="ledger-alert__text">{{ savings.error }}</span>
      </p>

      <section class="goal-hero">
        <CategoryChip :icon="goal.icon" :color="goal.color" size="xl" />
        <h2 class="goal-hero__name">{{ goal.name }}</h2>
        <p class="goal-hero__amt" :class="{ 'is-negative': isNegative }">
          <FitAmount :full="balance.full" :compact="balance.compact" />
        </p>
        <p class="goal-hero__target">
          trên mục tiêu <span class="money">{{ formatVnd(goal.targetVnd) }}</span>
        </p>
      </section>

      <div class="card goal-status">
        <GoalProgress :goal="goal" />
        <p class="goal-row__foot">
          <span>{{ remainingText(goal.balanceVnd, goal.targetVnd) }}</span>
          <span class="goal-row__pct">{{ progressPercent(goal.progress) }}%</span>
        </p>
        <p v-if="goal.targetDate" class="goal-status__date" :class="{ 'is-overdue': isOverdue }">
          <AppIcon :name="isOverdue ? 'alert' : 'calendar'" />
          {{ isOverdue ? 'Đã qua hạn' : 'Hạn' }} {{ formatDateWithYear(goal.targetDate) }}
        </p>
      </div>

      <p v-if="isNegative" class="savings-warn" role="status">
        <AppIcon name="alert" />
        <span>
          Số dư đang âm vì đã rút nhiều hơn số có, thường do hai máy cùng rút khi mất mạng. Hãy gửi
          thêm vào hoặc xoá một lần rút trong lịch sử.
        </span>
      </p>

      <h2 class="section-title">Lịch sử</h2>
      <ul v-if="history.length > 0" class="card rows">
        <li v-for="row in history" :key="row.entry.id" class="goal-move">
          <AuthorAvatar :created-by="row.entry.createdBy" size="md" />
          <span class="goal-move__main">
            <span class="goal-move__line">
              <span class="goal-move__label">{{ row.label }}</span>
              <span class="goal-move__amt money" :class="{ 'is-deposit': row.isDeposit }">
                {{ row.amount }}
              </span>
            </span>
            <span class="goal-move__sub">{{ row.date }}, {{ row.author }}</span>
            <span v-if="row.entry.note" class="goal-move__sub">{{ row.entry.note }}</span>
          </span>
          <button
            type="button"
            class="icon-btn goal-move__delete"
            :aria-label="`Xoá lần ${row.label.toLowerCase()} ${row.size}`"
            :disabled="isRemoving"
            @click="removeEntry(row.entry)"
          >
            <AppIcon name="trash" />
          </button>
        </li>
      </ul>
      <p v-else class="card savings-none">
        Chưa gửi khoản nào. Bấm Gửi vào để dành riêng tiền cho mục tiêu này.
      </p>
      <p class="footnote">Gửi và rút ở đây không tính là chi tiêu hay thu nhập.</p>

      <div class="card cells">
        <RouterLink :to="{ name: 'savings-goal-edit', params: { id: goal.id } }" class="cell">
          <span class="cell__icon"><AppIcon name="edit" /></span>
          <span class="cell__body"><span class="cell__title">Sửa mục tiêu</span></span>
          <AppIcon name="chevR" class="cell__chev" />
        </RouterLink>
      </div>
      <button type="button" class="btn btn--plain-danger btn--block" @click="isDeleteOpen = true">
        <AppIcon name="trash" />
        Xoá mục tiêu
      </button>
    </template>

    <EmptyState
      v-else-if="!isLeaving"
      title="Không tìm thấy mục tiêu"
      text="Mục tiêu này có thể đã bị xoá."
    >
      <RouterLink to="/savings" class="btn btn--primary">Về Tiết kiệm</RouterLink>
    </EmptyState>

    <template v-if="goal && savings.ready" #footer>
      <button
        type="button"
        class="btn savings-btn--outline"
        :disabled="goal.balanceVnd <= 0"
        @click="openSheet('withdraw')"
      >
        Rút ra
      </button>
      <button type="button" class="btn btn--primary" @click="openSheet('deposit')">Gửi vào</button>
    </template>

    <MoveSheet
      v-if="goal"
      v-model:show="isSheetOpen"
      :goal="goal"
      :direction="direction"
      :today="sheetToday"
      @done="showToast"
    />
    <ConfirmDialog
      v-model:show="isDeleteOpen"
      :title="`Xoá mục tiêu ${goal?.name ?? ''}?`"
      message="Tiền trong mục tiêu trở về phần chưa phân bổ, tổng để dành không đổi. Bạn có thể hoàn tác ngay sau đó."
      confirm-label="Xoá mục tiêu"
      @confirm="removeGoal"
    />
    <ToastHost position="top" />
  </LedgerScreen>
</template>
