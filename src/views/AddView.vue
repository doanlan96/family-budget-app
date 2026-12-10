<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import AmountDisplay from '@/components/ledger/AmountDisplay.vue'
import AmountKeypad from '@/components/ledger/AmountKeypad.vue'
import CategoryGrid from '@/components/ledger/CategoryGrid.vue'
import CategorySheet from '@/components/ledger/CategorySheet.vue'
import ConfirmDialog from '@/components/ledger/ConfirmDialog.vue'
import { orderByRecent } from '@/components/ledger/categoryOrder'
import DateChips from '@/components/ledger/DateChips.vue'
import DatePickerSheet from '@/components/ledger/DatePickerSheet.vue'
import { describeError } from '@/components/ledger/errors'
import NoteField from '@/components/ledger/NoteField.vue'
import ToastHost from '@/components/ledger/ToastHost.vue'
import { showToast } from '@/components/ledger/useToast'
import { useToday } from '@/components/ledger/useToday'
import SegmentedControl, { type SegmentOption } from '@/components/SegmentedControl.vue'
import { useBackNavigation } from '@/composables/useBackNavigation'
import { useDiscardGuard } from '@/composables/useDiscardGuard'
import type { Category, IsoDate, Kind, Transaction, Uuid } from '@/data/types'
import { addDays, isYearMonth, monthOf } from '@/domain/dates'
import { type AmountKey, applyAmountKey, formatSignedVnd } from '@/domain/money'
import { useLedgerStore } from '@/stores/ledger'
import type { TransactionInput } from '@/stores/ledgerTypes'
import { usePreferencesStore } from '@/stores/preferences'

/** Both `/add` and `/transactions/:id/edit`: same screen, edit mode has an `id` param. */
const route = useRoute()
const ledger = useLedgerStore()
const prefs = usePreferencesStore()
const today = useToday()

const KINDS: readonly SegmentOption<Kind>[] = [
  { value: 'expense', label: 'Chi' },
  { value: 'income', label: 'Thu' },
]
const QUICK_COUNT = 7
const FAR_FUTURE_DAYS = 30

const editId = computed<Uuid | null>(() =>
  typeof route.params.id === 'string' ? route.params.id : null,
)
const isEdit = computed(() => editId.value !== null)
const title = computed(() => (isEdit.value ? 'Sửa giao dịch' : 'Thêm giao dịch'))
const goBack = useBackNavigation(editId.value ? `/transactions/${editId.value}` : '/')

// ----------------------------------------------------------------- form state
const kind = ref<Kind>(route.query.type === 'income' ? 'income' : 'expense')
const digits = ref('')
const categoryId = ref<Uuid | null>(null)
const date = ref<IsoDate>(today.value)
const note = ref('')
const problem = ref<string | null>(null)
const isSaving = ref(false)

const original = computed<Transaction | null>(
  () => ledger.transactions.find((row) => row.id === editId.value) ?? null,
)
/** The row as it was when the form was filled: what the person's changes are measured against. */
const snapshot = shallowRef<Transaction | null>(null)
const isDeleted = ref(false)
const isLookingUp = ref(isEdit.value)
const isFilled = ref(!isEdit.value)

function applyOriginal(row: Transaction): void {
  snapshot.value = { ...row }
  kind.value = row.kind
  digits.value = String(row.amountVnd)
  categoryId.value = row.categoryId
  date.value = row.occurredOn
  note.value = row.note
  isFilled.value = true
}

// Edit mode: fill the form once the transaction is known. It may live in another month than the
// one loaded (page reload), in which case the `m` query hint says which month to load.
watch(
  [() => ledger.ready, original],
  async ([isReady, row]) => {
    if (!isEdit.value || isFilled.value || !isReady) return
    if (row) {
      applyOriginal(row)
      isLookingUp.value = false
      return
    }
    const hint = route.query.m
    if (typeof hint === 'string' && isYearMonth(hint) && hint !== ledger.month) {
      await ledger.setMonth(hint).catch(() => undefined)
      return
    }
    isLookingUp.value = false
  },
  { immediate: true },
)

const isNotFound = computed(
  () => isEdit.value && ledger.ready && !isLookingUp.value && !isFilled.value,
)
const isMissing = computed(() => isNotFound.value || isDeleted.value)

// ----------------------------------------------------------------- categories
const ordered = computed(() => orderByRecent(ledger.categories, ledger.transactions, kind.value))
const selectedCategory = computed<Category | null>(() =>
  categoryId.value ? ledger.categoryById(categoryId.value) : null,
)
/** The first seven, with the chosen one always among them (it may be hidden or deleted). */
const quick = computed<Category[]>(() => {
  const top = ordered.value.slice(0, QUICK_COUNT)
  const chosen = selectedCategory.value
  if (!chosen || top.some((c) => c.id === chosen.id)) return top
  return [chosen, ...top.slice(0, QUICK_COUNT - 1)]
})
const hasMore = computed(
  () => ordered.value.length > quick.value.filter((c) => ordered.value.includes(c)).length,
)

function defaultCategoryFor(next: Kind): Uuid | null {
  return ledger.lastUsedCategoryId(next) ?? ordered.value[0]?.id ?? null
}

// Add mode: preselect the last used category as soon as the categories are loaded.
watch(
  [() => ledger.ready, () => ledger.categories.length],
  () => {
    if (ledger.ready && !isEdit.value && categoryId.value === null) {
      categoryId.value = defaultCategoryFor(kind.value)
    }
  },
  { immediate: true },
)

function setKind(next: Kind): void {
  if (next === kind.value) return
  kind.value = next
  problem.value = null
  const row = snapshot.value
  categoryId.value = row?.kind === next ? row.categoryId : defaultCategoryFor(next)
}

const kindModel = computed<Kind>({
  get: () => kind.value,
  set: setKind,
})

// ----------------------------------------------------------------- date
const isFarFuture = computed(() => date.value > addDays(today.value, FAR_FUTURE_DAYS))
const isCategorySheetOpen = ref(false)
const isDateSheetOpen = ref(false)

// ----------------------------------------------------------------- keypad
function pressKey(key: AmountKey): void {
  digits.value = applyAmountKey(digits.value, key)
  problem.value = null
}

const hasOverlayOpen = computed(
  () => isCategorySheetOpen.value || isDateSheetOpen.value || isDiscardOpen.value,
)

/** A hardware keyboard (desktop, tablet) types digits without focusing anything first. */
function onWindowKeydown(event: KeyboardEvent): void {
  if (event.ctrlKey || event.metaKey || event.altKey || hasOverlayOpen.value) return
  const target = event.target
  if (target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return
  if (/^[0-9]$/.test(event.key)) {
    pressKey(event.key as AmountKey)
    event.preventDefault()
  } else if (event.key === 'Backspace') {
    pressKey('backspace')
    event.preventDefault()
  }
}
onMounted(() => window.addEventListener('keydown', onWindowKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onWindowKeydown))

// ----------------------------------------------------------------- leaving
const isDirty = computed(() => {
  if (!isEdit.value) return digits.value !== '' || note.value.trim() !== ''
  const row = snapshot.value
  // A deleted row has nothing left to save, so leaving asks nothing.
  if (!row || isDeleted.value) return false
  return (
    row.kind !== kind.value ||
    String(row.amountVnd) !== digits.value ||
    row.categoryId !== categoryId.value ||
    row.occurredOn !== date.value ||
    row.note !== note.value
  )
})

const { isDiscardOpen, discardAndLeave, cancelDiscard, allowLeave } = useDiscardGuard(isDirty)

// ----------------------------------------------------------------- saving
const amountVnd = computed(() => Number(digits.value || 0))
const canSave = computed(() => amountVnd.value > 0 && categoryId.value !== null)

function changedFields(row: Transaction): Partial<TransactionInput> {
  const patch: Partial<TransactionInput> = {}
  if (row.kind !== kind.value) patch.kind = kind.value
  if (row.amountVnd !== amountVnd.value) patch.amountVnd = amountVnd.value
  if (row.categoryId !== categoryId.value && categoryId.value) patch.categoryId = categoryId.value
  if (row.occurredOn !== date.value) patch.occurredOn = date.value
  if (row.note !== note.value.trim()) patch.note = note.value.trim()
  return patch
}

/**
 * Writes only what the person changed, so a value synced in meanwhile is not overwritten.
 * Never adds a row: resolves `false` when the edited one no longer exists.
 */
async function saveEdit(id: Uuid): Promise<boolean> {
  const row = snapshot.value
  if (!row || !(await ledger.findTransaction(id))) return false
  const patch = changedFields(row)
  if (Object.keys(patch).length > 0) await ledger.updateTransaction(id, patch)
  return true
}

async function save(): Promise<void> {
  if (isSaving.value || isMissing.value) return
  problem.value = null
  if (amountVnd.value <= 0) {
    problem.value = 'Nhập số tiền lớn hơn 0.'
    return
  }
  if (categoryId.value === null) {
    problem.value = 'Chọn một danh mục.'
    return
  }
  // Immediate feedback: the Lưu key shows its busy state before the first await.
  isSaving.value = true
  const categoryName = selectedCategory.value?.name ?? ''
  try {
    const savedKind = kind.value
    const savedAmount = amountVnd.value
    const savedDate = date.value
    const id = editId.value
    if (id !== null) {
      if (!(await saveEdit(id))) {
        isDeleted.value = true
        return
      }
    } else {
      await ledger.addTransaction({
        kind: savedKind,
        amountVnd: savedAmount,
        categoryId: categoryId.value,
        occurredOn: savedDate,
        note: note.value.trim(),
      })
    }
    // Show the month the row now lives in, so going back (or the next entry) finds it.
    if (monthOf(savedDate) !== ledger.month) await ledger.setMonth(monthOf(savedDate))
    showToast(
      id !== null
        ? 'Đã lưu thay đổi'
        : `Đã thêm ${formatSignedVnd(savedKind, savedAmount)} · ${categoryName}`,
    )
    if (id === null && prefs.afterSave === 'continue') {
      digits.value = ''
      note.value = ''
      return
    }
    allowLeave()
    goBack()
  } catch (cause) {
    problem.value = describeError(cause).message
  } finally {
    isSaving.value = false
  }
}

function pickCategory(id: Uuid): void {
  categoryId.value = id
  problem.value = null
}

function close(): void {
  goBack()
}
</script>

<template>
  <main class="screen screen--modal screen--add" :class="`is-${kind}`">
    <header class="appbar add-head">
      <button type="button" class="icon-btn" aria-label="Đóng" @click="close">
        <AppIcon name="close" />
      </button>
      <h1 class="sr-only" tabindex="-1">{{ title }}</h1>
      <SegmentedControl v-model="kindModel" :options="KINDS" label="Loại giao dịch" />
      <span class="add-head__side">
        <span v-if="isEdit" class="tag">Đang sửa</span>
      </span>
    </header>

    <div v-if="isMissing" class="add-body add-body--message">
      <div class="ledger-empty" role="status">
        <h2 class="ledger-empty__title">
          {{ isDeleted ? 'Giao dịch đã bị xoá' : 'Không tìm thấy giao dịch' }}
        </h2>
        <p class="ledger-empty__text">
          {{
            isDeleted
              ? 'Giao dịch này không còn trong sổ nên thay đổi chưa được lưu.'
              : 'Giao dịch này có thể đã bị xoá.'
          }}
        </p>
        <RouterLink to="/" class="btn btn--primary">Về trang Tháng</RouterLink>
      </div>
    </div>

    <template v-else>
      <div class="add-body">
        <AmountDisplay :kind="kind" :digits="digits" />
        <p v-if="problem" class="add-problem" role="alert">
          <AppIcon name="alert" />
          <span>{{ problem }}</span>
        </p>

        <NoteField v-model="note" />

        <div class="add-cats">
          <div class="add-label">
            <span>Danh mục</span>
            <span class="add-label__hint">Dùng gần đây trước</span>
          </div>
          <div v-if="!ledger.ready" class="catgrid catgrid--skeleton" aria-busy="true">
            <span v-for="n in 8" :key="n" class="skel skel--cell" />
          </div>
          <CategoryGrid
            v-else
            :categories="quick"
            :selected-id="categoryId"
            :has-more="hasMore"
            @select="pickCategory"
            @more="isCategorySheetOpen = true"
          />
        </div>

        <div class="add-date">
          <div class="add-label"><span>Ngày</span></div>
          <DateChips
            :date="date"
            :today="today"
            @pick="(next) => (date = next)"
            @more="isDateSheetOpen = true"
          />
          <p v-if="isFarFuture" class="add-warn" role="status">
            <AppIcon name="alert" />
            <span>Ngày này còn rất xa. Kiểm tra lại nhé.</span>
          </p>
        </div>
      </div>

      <AmountKeypad :can-save="canSave" :is-saving="isSaving" @key="pressKey" @save="save" />
    </template>

    <CategorySheet
      v-model:show="isCategorySheetOpen"
      :categories="ordered"
      :selected-id="categoryId"
      @select="pickCategory"
    />
    <DatePickerSheet
      v-model:show="isDateSheetOpen"
      :date="date"
      :today="today"
      @pick="(next) => (date = next)"
    />
    <ConfirmDialog
      v-model:show="isDiscardOpen"
      title="Bỏ thay đổi?"
      message="Số tiền và ghi chú bạn vừa nhập sẽ không được lưu."
      confirm-label="Bỏ"
      cancel-label="Tiếp tục nhập"
      @confirm="discardAndLeave"
      @cancel="cancelDiscard"
    />
    <ToastHost position="top" />
  </main>
</template>
