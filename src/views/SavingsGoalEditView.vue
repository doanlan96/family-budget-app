<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import { groupDigits } from '@/components/budget/budgetCopy'
import CategoryChip from '@/components/ledger/CategoryChip.vue'
import ColorPicker from '@/components/ledger/ColorPicker.vue'
import { COLOR_SLOTS } from '@/components/ledger/categoryIcons'
import EmptyState from '@/components/ledger/EmptyState.vue'
import { describeError } from '@/components/ledger/errors'
import IconPicker from '@/components/ledger/IconPicker.vue'
import LedgerScreen from '@/components/ledger/LedgerScreen.vue'
import ToastHost from '@/components/ledger/ToastHost.vue'
import { showToast } from '@/components/ledger/useToast'
import MoneyField from '@/components/savings/MoneyField.vue'
import { useSavingsScreen } from '@/components/savings/useSavingsScreen'
import { useBackNavigation } from '@/composables/useBackNavigation'
import { MAX_CATEGORY_NAME_LENGTH } from '@/data/validation'
import { parseAmountInput } from '@/domain/money'

/** Both `/savings/goals/new` and `/savings/goals/:id/edit`. */
const route = useRoute()
const { savings, isFailed, retry } = useSavingsScreen()

const isNew = computed(() => route.name === 'savings-goal-new')
const editId = computed(() => (isNew.value ? null : String(route.params.id ?? '')))
const existing = computed(() => savings.goals.find((goal) => goal.id === editId.value) ?? null)
const backTo = computed(() => (isNew.value ? '/savings' : `/savings/goals/${editId.value}`))
const goBack = useBackNavigation(backTo.value)

const name = ref('')
const targetText = ref('')
const targetDate = ref('')
const icon = ref('gift')
const color = ref(1)
const hasPickedColor = ref(false)
const isFilled = ref(false)
const hasTriedToSave = ref(false)
const isSaving = ref(false)
const problem = ref<string | null>(null)

watch(
  [() => savings.ready, existing],
  ([isReady, row]) => {
    if (!isReady || isFilled.value) return
    if (row) {
      name.value = row.name
      targetText.value = groupDigits(String(row.targetVnd))
      targetDate.value = row.targetDate ?? ''
      icon.value = row.icon
      color.value = row.color
      isFilled.value = true
    } else if (isNew.value) {
      // A new goal gets the next colour, so the slices of the total are easy to tell apart.
      if (!hasPickedColor.value) color.value = (savings.goals.length % COLOR_SLOTS.length) + 1
      isFilled.value = true
    }
  },
  { immediate: true },
)

const trimmed = computed(() => name.value.trim())
const target = computed(() => parseAmountInput(targetText.value))
const nameError = computed(() =>
  hasTriedToSave.value && trimmed.value === '' ? 'Nhập tên mục tiêu.' : null,
)
const targetError = computed(() =>
  hasTriedToSave.value && target.value === null ? 'Nhập số tiền cần để dành.' : null,
)

const isNotFound = computed(() => !isNew.value && savings.ready && existing.value === null)
const screenTitle = computed(() => (isNew.value ? 'Mục tiêu mới' : 'Sửa mục tiêu'))

function pickColor(slot: number): void {
  hasPickedColor.value = true
  color.value = slot
}

async function save(): Promise<void> {
  hasTriedToSave.value = true
  problem.value = null
  const targetVnd = target.value
  if (trimmed.value === '' || targetVnd === null || isSaving.value) return
  isSaving.value = true
  try {
    await savings.saveGoal({
      id: existing.value?.id,
      name: trimmed.value,
      icon: icon.value,
      color: color.value,
      targetVnd,
      targetDate: targetDate.value || null,
    })
    showToast('Đã lưu mục tiêu')
    goBack()
  } catch (cause) {
    problem.value = describeError(cause).message
    savings.clearError()
  } finally {
    isSaving.value = false
  }
}
</script>

<template>
  <LedgerScreen :title="screenTitle" :back-to="backTo">
    <EmptyState v-if="isFailed" title="Chưa xem được mục tiêu" :text="savings.error ?? ''">
      <button type="button" class="btn btn--primary" @click="retry">
        <AppIcon name="sync" />
        Thử lại
      </button>
    </EmptyState>

    <div v-else-if="!savings.ready" class="savings-skeleton" aria-busy="true" aria-label="Đang tải">
      <span class="skel skel--hero" />
      <div class="card savings-skeleton__card"><span class="skel skel--row" /></div>
    </div>

    <EmptyState
      v-else-if="isNotFound"
      title="Không tìm thấy mục tiêu"
      text="Mục tiêu này có thể đã bị xoá."
    >
      <RouterLink to="/savings" class="btn btn--primary">Về Tiết kiệm</RouterLink>
    </EmptyState>

    <template v-else>
      <div class="cat-preview">
        <CategoryChip :icon="icon" :color="color" size="xl" />
        <p class="cat-preview__name">{{ trimmed || 'Tên mục tiêu' }}</p>
      </div>

      <form class="card form savings-form" novalidate @submit.prevent="save">
        <div class="field">
          <label class="field__label" for="goal-name">Tên</label>
          <input
            id="goal-name"
            v-model="name"
            class="text-input"
            :class="{ 'is-error': nameError }"
            type="text"
            placeholder="Ví dụ: Du lịch"
            autocomplete="off"
            :maxlength="MAX_CATEGORY_NAME_LENGTH"
            :aria-invalid="nameError !== null"
            :aria-describedby="nameError ? 'goal-name-error' : undefined"
          >
          <p v-if="nameError" id="goal-name-error" class="field__error" role="alert">
            {{ nameError }}
          </p>
        </div>
        <MoneyField v-model="targetText" label="Cần để dành" :error="targetError" />
        <div class="field">
          <label class="field__label" for="goal-date">Hạn (không bắt buộc)</label>
          <input id="goal-date" v-model="targetDate" class="text-input" type="date">
          <button
            v-if="targetDate"
            type="button"
            class="savings-sheet__chip"
            @click="targetDate = ''"
          >
            Bỏ hạn
          </button>
        </div>
      </form>

      <h2 class="section-title">Biểu tượng</h2>
      <IconPicker v-model="icon" />
      <h2 class="section-title">Màu</h2>
      <ColorPicker :model-value="color" @update:model-value="pickColor" />

      <p v-if="problem" class="ledger-alert" role="alert">
        <AppIcon name="alert" />
        <span class="ledger-alert__text">{{ problem }}</span>
      </p>
    </template>

    <template v-if="savings.ready && !isNotFound" #footer>
      <button type="button" class="btn btn--primary btn--block" :disabled="isSaving" @click="save">
        Lưu mục tiêu
      </button>
    </template>
    <ToastHost position="top" />
  </LedgerScreen>
</template>
