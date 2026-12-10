<script setup lang="ts">
import { computed, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import ConfirmSheet from '@/components/recurring/ConfirmSheet.vue'
import RuleFormFields from '@/components/recurring/RuleFormFields.vue'
import { useRuleEditor } from '@/components/recurring/useRuleEditor'
import ScreenLayout from '@/components/ScreenLayout.vue'

const route = useRoute()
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
  missingCount,
  pastMessage,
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
  <ScreenLayout :title="title" variant="push" back-to="/recurring">
    <p v-if="isNotFound" class="rec-empty" role="status">
      Không tìm thấy khoản định kỳ này. Có thể nó đã bị xoá trên máy kia.
    </p>
    <div v-else-if="!draft" class="rec-skeleton" role="status" aria-label="Đang tải" />
    <form v-else class="rec-editor" novalidate @submit.prevent="save">
      <RuleFormFields
        v-model:draft="draft"
        :categories="categories"
        :errors="errors"
        :today-date="todayDate"
        :preview="preview"
      />

      <p v-if="saveError" class="rec-alert" role="alert">{{ saveError }}</p>

      <div class="rec-actionbar">
        <button type="submit" class="btn btn--primary btn--block" :disabled="isSaving">Lưu</button>
        <button
          v-if="!isNew"
          type="button"
          class="btn btn--block rec-btn--danger-plain"
          @click="isDeleteOpen = true"
        >
          Xoá khoản định kỳ
        </button>
      </div>

      <ConfirmSheet
        v-model:show="isPastConfirmOpen"
        title="Thêm các khoản đã đến hạn?"
        :message="pastMessage"
        :confirm-label="`Lưu và thêm ${missingCount} giao dịch`"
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
  </ScreenLayout>
</template>
