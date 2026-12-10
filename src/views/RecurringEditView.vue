<script setup lang="ts">
import { computed, onUnmounted, useId } from 'vue'
import { useRoute } from 'vue-router'
import LedgerScreen from '@/components/ledger/LedgerScreen.vue'
import ConfirmSheet from '@/components/recurring/ConfirmSheet.vue'
import RuleFormFields from '@/components/recurring/RuleFormFields.vue'
import { useRuleEditor } from '@/components/recurring/useRuleEditor'

const route = useRoute()
const formId = useId()
const ruleId = computed(() => (route.name === 'recurring-new' ? null : String(route.params.id)))
const initialKind = route.query.kind === 'income' ? 'income' : 'expense'

const {
  draft,
  errors,
  preview,
  categories,
  todayDate,
  isNew,
  isNotFound,
  isSaving,
  saveError,
  confirmCopy,
  isPastConfirmOpen,
  isDeleteOpen,
  save,
  commit,
  confirmDelete,
  dispose,
} = useRuleEditor({ ruleId, initialKind })
onUnmounted(dispose)

const title = computed(() => (isNew.value ? 'Khoản định kỳ mới' : 'Sửa khoản định kỳ'))
</script>

<template>
  <LedgerScreen :title="title" back-to="/recurring">
    <p v-if="isNotFound" class="rec-empty" role="status">
      Không tìm thấy khoản định kỳ này. Có thể nó đã bị xoá trên máy kia.
    </p>
    <div v-else-if="!draft" class="rec-skeleton" role="status" aria-label="Đang tải" />
    <form v-else :id="formId" class="rec-editor" novalidate @submit.prevent="save">
      <RuleFormFields
        v-model:draft="draft"
        :categories="categories"
        :errors="errors"
        :today-date="todayDate"
        :preview="preview"
      />

      <p v-if="saveError" class="rec-alert" role="alert">{{ saveError }}</p>

      <button
        v-if="!isNew"
        type="button"
        class="btn btn--block rec-btn--danger-plain"
        @click="isDeleteOpen = true"
      >
        Xoá khoản định kỳ
      </button>

      <ConfirmSheet
        v-model:show="isPastConfirmOpen"
        :title="confirmCopy.title"
        :message="confirmCopy.message"
        :confirm-label="confirmCopy.confirmLabel"
        :is-busy="isSaving"
        @confirm="commit"
      />
      <ConfirmSheet
        v-model:show="isDeleteOpen"
        title="Xoá khoản định kỳ?"
        message="Từ nay app sẽ không tự thêm khoản này nữa. Các giao dịch đã được tạo trước đó vẫn nằm trong sổ."
        confirm-label="Xoá khoản định kỳ"
        is-danger
        :is-busy="isSaving"
        @confirm="confirmDelete"
      />
    </form>

    <template v-if="draft && !isNotFound" #footer>
      <button type="submit" :form="formId" class="btn btn--primary btn--block" :disabled="isSaving">
        Lưu
      </button>
    </template>
  </LedgerScreen>
</template>
