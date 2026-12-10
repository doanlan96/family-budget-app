<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import BudgetLimitSheet, { type BudgetTarget } from '@/components/budget/BudgetLimitSheet.vue'
import BudgetMonthSwitcher from '@/components/budget/BudgetMonthSwitcher.vue'
import BudgetRow from '@/components/budget/BudgetRow.vue'
import BudgetTotalCard from '@/components/budget/BudgetTotalCard.vue'
import BudgetUnsetRow from '@/components/budget/BudgetUnsetRow.vue'
import ScreenLayout from '@/components/ScreenLayout.vue'
import type { Category } from '@/data/types'
import type { BudgetStatus } from '@/domain/budget'
import { useBudgetStore } from '@/stores/budgets'
import { useLedgerStore } from '@/stores/ledger'

const budgets = useBudgetStore()
const ledger = useLedgerStore()

const isSheetOpen = ref(false)
const target = ref<BudgetTarget | null>(null)
const toastMessage = ref<string | null>(null)
let toastTimer = 0

const hasNoCategories = computed(() => budgets.isReady && ledger.expenseCategories.length === 0)

function openSheet(next: BudgetTarget): void {
  target.value = next
  isSheetOpen.value = true
}

function editStatus(status: BudgetStatus): void {
  openSheet({
    categoryId: status.category?.id ?? null,
    category: status.category,
    limitVnd: status.limitVnd,
  })
}

function setForCategory(category: Category): void {
  openSheet({ categoryId: category.id, category, limitVnd: null })
}

function editTotal(): void {
  openSheet({ categoryId: null, category: null, limitVnd: budgets.total?.limitVnd ?? null })
}

function showToast(message: string): void {
  toastMessage.value = message
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    toastMessage.value = null
  }, 3000)
}

onUnmounted(() => window.clearTimeout(toastTimer))
</script>

<template>
  <ScreenLayout title="Ngân sách">
    <BudgetMonthSwitcher
      :label="budgets.monthLabel"
      :is-busy="budgets.isMonthLoading"
      @shift="budgets.shiftMonth"
    />

    <p v-if="budgets.error" class="budget-error" role="alert">{{ budgets.error }}</p>

    <div v-if="!budgets.isReady" class="budget-skeleton" aria-busy="true" aria-label="Đang tải ngân sách">
      <div class="card budget-skeleton__card">
        <span class="skel skel--line" />
        <span class="skel skel--big" />
        <span class="skel skel--bar" />
      </div>
      <div class="card budget-skeleton__list">
        <span v-for="n in 3" :key="n" class="skel skel--row" />
      </div>
    </div>

    <template v-else>
      <BudgetTotalCard :total="budgets.total" :spent-vnd="budgets.monthExpenseVnd" @edit="editTotal" />

      <section v-if="budgets.isEmpty" class="card budget-empty" aria-labelledby="budget-empty-title">
        <span class="budget-empty__art" aria-hidden="true"><AppIcon name="target" /></span>
        <h2 id="budget-empty-title" class="budget-empty__title">Chưa đặt hạn mức nào</h2>
        <p class="budget-empty__text">
          Đặt hạn mức cho cả nhà hoặc từng danh mục. Sổ Nhà sẽ nhắc khi dùng đến 80% và khi vượt.
        </p>
      </section>

      <template v-if="budgets.categoryStatuses.length > 0">
        <h2 class="section-title">Theo danh mục</h2>
        <ul class="card budget-rows">
          <BudgetRow
            v-for="status in budgets.categoryStatuses"
            :key="status.budget.id"
            :status="status"
            @edit="editStatus"
          />
        </ul>
      </template>

      <template v-if="budgets.unsetCategories.length > 0">
        <h2 class="section-title">Chưa đặt hạn mức</h2>
        <ul class="card budget-rows">
          <BudgetUnsetRow
            v-for="category in budgets.unsetCategories"
            :key="category.id"
            :category="category"
            @set="setForCategory"
          />
        </ul>
      </template>

      <p v-if="hasNoCategories" class="footnote">
        Chưa có danh mục chi nào. Thêm danh mục ở Cài đặt để đặt hạn mức.
      </p>

      <div class="card cells">
        <RouterLink to="/recurring" class="cell">
          <span class="cell__icon"><AppIcon name="repeat" /></span>
          <span class="cell__body"><span class="cell__title">Giao dịch định kỳ</span></span>
          <AppIcon name="chevR" class="cell__chev" />
        </RouterLink>
      </div>
    </template>

    <BudgetLimitSheet v-model:show="isSheetOpen" :target="target" @done="showToast" />

    <div class="budget-toast" aria-live="polite">
      <p v-if="toastMessage" class="toast">
        <AppIcon name="check" />
        <span class="toast__msg">{{ toastMessage }}</span>
      </p>
    </div>
  </ScreenLayout>
</template>
