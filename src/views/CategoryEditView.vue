<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import CategoryChip from '@/components/ledger/CategoryChip.vue'
import ColorPicker from '@/components/ledger/ColorPicker.vue'
import ConfirmDialog from '@/components/ledger/ConfirmDialog.vue'
import EmptyState from '@/components/ledger/EmptyState.vue'
import { describeError } from '@/components/ledger/errors'
import IconPicker from '@/components/ledger/IconPicker.vue'
import LedgerScreen from '@/components/ledger/LedgerScreen.vue'
import { nextPopState } from '@/components/ledger/overlayNav'
import ToastHost from '@/components/ledger/ToastHost.vue'
import { showToast } from '@/components/ledger/useToast'
import { useBackNavigation } from '@/composables/useBackNavigation'
import type { Category, Kind } from '@/data/types'
import { useLedgerStore } from '@/stores/ledger'

/** Both `/categories/new?type=` and `/categories/:id`. */
const route = useRoute()
const ledger = useLedgerStore()

const NAME_MAX = 30

const isNew = computed(() => route.name === 'category-new')
const editId = computed(() => (isNew.value ? null : String(route.params.id ?? '')))
const existing = computed<Category | null>(
  () => ledger.categories.find((c) => c.id === editId.value) ?? null,
)
const kind = computed<Kind>(() =>
  isNew.value
    ? route.query.type === 'income'
      ? 'income'
      : 'expense'
    : (existing.value?.kind ?? 'expense'),
)
const goBack = useBackNavigation(`/categories${kind.value === 'income' ? '?type=income' : ''}`)

const name = ref('')
const icon = ref('tag')
const color = ref(6)
const isHidden = ref(false)
const isFilled = ref(isNew.value)
const hasTriedToSave = ref(false)
const isSaving = ref(false)
const problem = ref<string | null>(null)

watch(
  existing,
  (row) => {
    if (row && !isFilled.value) {
      name.value = row.name
      icon.value = row.icon
      color.value = row.color
      isHidden.value = row.hidden
      isFilled.value = true
    }
  },
  { immediate: true },
)

const trimmed = computed(() => name.value.trim())
/** Case-insensitive, per kind, ignoring the category being edited (hidden ones count too). */
const isDuplicate = computed(() => {
  const wanted = trimmed.value.toLocaleLowerCase('vi')
  return ledger.categories.some(
    (c) =>
      c.kind === kind.value &&
      c.id !== editId.value &&
      c.name.trim().toLocaleLowerCase('vi') === wanted,
  )
})
const nameError = computed<string | null>(() => {
  if (trimmed.value.length === 0) return hasTriedToSave.value ? 'Nhập tên danh mục.' : null
  if (trimmed.value.length > NAME_MAX) return `Tên tối đa ${NAME_MAX} ký tự.`
  if (isDuplicate.value) return 'Đã có danh mục tên này.'
  return null
})
const canSave = computed(() => trimmed.value.length > 0 && nameError.value === null)

const isNotFound = computed(() => !isNew.value && ledger.ready && existing.value === null)
const isLoading = computed(() => !isNew.value && !ledger.ready)
const screenTitle = computed(() => (isNew.value ? 'Danh mục mới' : 'Sửa danh mục'))
const kindName = computed(() => (kind.value === 'income' ? 'thu' : 'chi'))

async function save(): Promise<void> {
  hasTriedToSave.value = true
  problem.value = null
  if (!canSave.value || isSaving.value) return
  isSaving.value = true
  try {
    await ledger.saveCategory({
      id: existing.value?.id,
      kind: kind.value,
      name: trimmed.value,
      icon: icon.value,
      color: color.value,
      hidden: isHidden.value,
    })
    showToast('Đã lưu danh mục')
    goBack()
  } catch (cause) {
    problem.value = describeError(cause).message
  } finally {
    isSaving.value = false
  }
}

const isDeleteOpen = ref(false)
async function remove(): Promise<void> {
  const row = existing.value
  if (!row) return
  const overlayClosed = nextPopState()
  try {
    await ledger.deleteCategory(row.id)
    await overlayClosed
    showToast(`Đã xoá danh mục ${row.name}`)
    goBack()
  } catch (cause) {
    problem.value = describeError(cause).message
  }
}
</script>

<template>
  <LedgerScreen :title="screenTitle" :back-to="`/categories${kind === 'income' ? '?type=income' : ''}`">
    <div v-if="isLoading" class="cat-edit-skeleton" aria-busy="true" aria-label="Đang tải">
      <span class="skel skel--hero" />
      <div class="card form"><span class="skel skel--kv" /></div>
    </div>

    <EmptyState
      v-else-if="isNotFound"
      title="Không tìm thấy danh mục"
      text="Danh mục này có thể đã bị xoá."
    >
      <RouterLink to="/categories" class="btn btn--primary">Về danh sách danh mục</RouterLink>
    </EmptyState>

    <template v-else>
      <div class="cat-preview">
        <CategoryChip :icon="icon" :color="color" size="xl" />
        <p class="cat-preview__name">{{ trimmed || 'Tên danh mục' }}</p>
        <p class="cat-preview__kind">Danh mục {{ kindName }}</p>
      </div>

      <form class="card form" novalidate @submit.prevent="save">
        <div class="field">
          <label class="field__label" for="category-name">Tên</label>
          <input
            id="category-name"
            v-model="name"
            class="text-input"
            :class="{ 'is-error': nameError }"
            type="text"
            :maxlength="NAME_MAX"
            placeholder="Ví dụ: Cà phê"
            autocomplete="off"
            :aria-invalid="nameError !== null"
            :aria-describedby="nameError ? 'category-name-error' : undefined"
          />
          <p v-if="nameError" id="category-name-error" class="field__error" role="alert">
            {{ nameError }}
          </p>
        </div>
      </form>

      <h2 class="section-title">Biểu tượng</h2>
      <IconPicker v-model="icon" />
      <h2 class="section-title">Màu</h2>
      <ColorPicker v-model="color" />

      <ul class="card rows">
        <li class="row-static">
          <span class="cell__icon"><AppIcon name="eyeOff" /></span>
          <label class="row-static__main" for="category-hidden">
            <span class="row-static__title">Ẩn danh mục</span>
            <span class="row-static__sub">Giữ giao dịch cũ, không hiện khi thêm mới</span>
          </label>
          <button
            id="category-hidden"
            type="button"
            class="toggle"
            :class="{ 'is-on': isHidden }"
            role="switch"
            :aria-checked="isHidden"
            @click="isHidden = !isHidden"
          >
            <span />
          </button>
        </li>
      </ul>

      <p v-if="problem" class="ledger-alert" role="alert">
        <AppIcon name="alert" />
        <span class="ledger-alert__text">{{ problem }}</span>
      </p>

      <button
        v-if="existing"
        type="button"
        class="btn btn--plain-danger btn--block"
        @click="isDeleteOpen = true"
      >
        <AppIcon name="trash" />
        Xoá danh mục
      </button>
    </template>

    <template v-if="!isLoading && !isNotFound" #footer>
      <button
        type="button"
        class="btn btn--primary btn--block"
        :aria-disabled="!canSave || isSaving"
        @click="save"
      >
        Lưu danh mục
      </button>
    </template>

    <ConfirmDialog
      v-model:show="isDeleteOpen"
      :title="`Xoá danh mục ${existing?.name ?? ''}?`"
      message="Các giao dịch cũ vẫn giữ tên danh mục này và hiện nhãn Đã xoá. Bạn sẽ không chọn được danh mục này cho giao dịch mới."
      confirm-label="Xoá danh mục"
      @confirm="remove"
    />
    <ToastHost />
  </LedgerScreen>
</template>
