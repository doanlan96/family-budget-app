<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import AuthorAvatar from '@/components/ledger/AuthorAvatar.vue'
import { signedAmountTexts } from '@/components/ledger/amountFit'
import { authorInfo } from '@/components/ledger/author'
import CategoryChip from '@/components/ledger/CategoryChip.vue'
import ConfirmDialog from '@/components/ledger/ConfirmDialog.vue'
import EmptyState from '@/components/ledger/EmptyState.vue'
import { describeError } from '@/components/ledger/errors'
import FitAmount from '@/components/ledger/FitAmount.vue'
import { categoryView, formatCreatedAt } from '@/components/ledger/format'
import LedgerScreen from '@/components/ledger/LedgerScreen.vue'
import { nextPopState } from '@/components/ledger/overlayNav'
import ToastHost from '@/components/ledger/ToastHost.vue'
import { showToast } from '@/components/ledger/useToast'
import { useBackNavigation } from '@/composables/useBackNavigation'
import type { Transaction } from '@/data/types'
import { formatFullDate, isYearMonth } from '@/domain/dates'
import { useLedgerStore } from '@/stores/ledger'

const route = useRoute()
const ledger = useLedgerStore()
const goBack = useBackNavigation('/')

const id = computed(() => String(route.params.id ?? ''))
const transaction = computed<Transaction | null>(
  () => ledger.transactions.find((row) => row.id === id.value) ?? null,
)

// The row may belong to a month other than the loaded one (the page was reloaded on this URL):
// the list adds `?m=YYYY-MM` to its links so the right month can be loaded here.
const isLookingUp = ref(true)
watch(
  [() => ledger.ready, transaction],
  async ([isReady, row]) => {
    if (!isReady || row) {
      if (isReady) isLookingUp.value = false
      return
    }
    const hint = route.query.m
    if (
      isLookingUp.value &&
      typeof hint === 'string' &&
      isYearMonth(hint) &&
      hint !== ledger.month
    ) {
      await ledger.setMonth(hint).catch(() => undefined)
    }
    isLookingUp.value = false
  },
  { immediate: true },
)

const isLoading = computed(() => !ledger.ready || (isLookingUp.value && !transaction.value))
const view = computed(() =>
  categoryView(transaction.value ? ledger.categoryById(transaction.value.categoryId) : null),
)
const isIncome = computed(() => transaction.value?.kind === 'income')
const amount = computed(() =>
  transaction.value ? signedAmountTexts(transaction.value.kind, transaction.value.amountVnd) : null,
)
const author = computed(() => authorInfo(transaction.value?.createdBy ?? null))

const isDeleteOpen = ref(false)
const isDeleting = ref(false)

async function remove(): Promise<void> {
  const row = transaction.value
  if (!row || isDeleting.value) return
  isDeleting.value = true
  const overlayClosed = nextPopState()
  try {
    const undo = await ledger.deleteTransaction(row.id)
    await overlayClosed
    showToast('Đã xoá giao dịch', {
      action: {
        label: 'Hoàn tác',
        run: async () => {
          try {
            await undo()
            showToast('Đã hoàn tác')
          } catch (cause) {
            showToast(describeError(cause).message, { kind: 'error' })
          }
        },
      },
    })
    goBack()
  } catch (cause) {
    showToast(describeError(cause).message, { kind: 'error' })
  } finally {
    isDeleting.value = false
  }
}
</script>

<template>
  <LedgerScreen title="Chi tiết" back-to="/">
    <div v-if="isLoading" class="tx-detail-skeleton" aria-busy="true" aria-label="Đang tải">
      <span class="skel skel--hero" />
      <span class="skel skel--big" />
      <div class="card kv"><span class="skel skel--kv" /></div>
    </div>

    <EmptyState
      v-else-if="!transaction || !amount"
      title="Không tìm thấy giao dịch"
      text="Giao dịch này có thể đã bị xoá."
    >
      <RouterLink to="/" class="btn btn--primary">Về trang Tháng</RouterLink>
    </EmptyState>

    <template v-else>
      <section class="detail-hero">
        <CategoryChip :icon="view.icon" :color="view.color" size="xl" :is-income="isIncome" />
        <p class="detail-hero__type">{{ isIncome ? 'Thu nhập' : 'Chi tiêu' }}</p>
        <p class="detail-hero__amt" :class="isIncome ? 'amt--income' : 'amt--expense'">
          <FitAmount :full="amount.full" :compact="amount.compact" />
        </p>
        <p class="detail-hero__note">{{ transaction.note.trim() || view.name }}</p>
        <p v-if="transaction.recurringRuleId !== null" class="detail-hero__tags">
          <span class="tag tag--accent">Từ giao dịch định kỳ</span>
        </p>
      </section>

      <dl class="card kv">
        <div>
          <dt>Ngày</dt>
          <dd>{{ formatFullDate(transaction.occurredOn) }}</dd>
        </div>
        <div>
          <dt>Danh mục</dt>
          <dd>
            <span class="inline-chip">
              <CategoryChip :icon="view.icon" :color="view.color" size="xs" />
              {{ view.name }}
              <span v-if="view.isDeleted" class="tag">Đã xoá</span>
            </span>
          </dd>
        </div>
        <div>
          <dt>Người nhập</dt>
          <dd>
            <span class="inline-chip">
              <AuthorAvatar :created-by="transaction.createdBy" />
              {{ author.name }}
            </span>
          </dd>
        </div>
        <div>
          <dt>Ghi chú</dt>
          <dd>
            <template v-if="transaction.note.trim()">{{ transaction.note }}</template>
            <span v-else class="muted">Không có</span>
          </dd>
        </div>
        <div>
          <dt>Nhập lúc</dt>
          <dd>{{ formatCreatedAt(transaction.createdAt) }}</dd>
        </div>
      </dl>
    </template>

    <template v-if="transaction && !isLoading" #footer>
      <button
        type="button"
        class="btn btn--danger-outline"
        :disabled="isDeleting"
        @click="isDeleteOpen = true"
      >
        <AppIcon name="trash" />
        Xoá
      </button>
      <RouterLink
        class="btn btn--primary"
        :to="{ name: 'transaction-edit', params: { id: transaction.id }, query: { m: ledger.month } }"
      >
        <AppIcon name="edit" />
        Sửa
      </RouterLink>
    </template>

    <ConfirmDialog
      v-model:show="isDeleteOpen"
      title="Xoá giao dịch này?"
      message="Giao dịch sẽ biến mất khỏi sổ. Bạn có thể hoàn tác ngay sau đó."
      confirm-label="Xoá"
      @confirm="remove"
    />
    <ToastHost />
  </LedgerScreen>
</template>
