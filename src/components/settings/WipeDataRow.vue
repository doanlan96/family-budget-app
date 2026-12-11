<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import ConfirmDialog from '@/components/ledger/ConfirmDialog.vue'
import { type UnsyncedSummary, useWipeDevice } from '@/composables/useWipeDevice'

const { isWiping, readUnsynced, wipe } = useWipeDevice()

const isOpen = ref(false)
const typed = ref('')
const unsynced = ref<UnsyncedSummary>({ isBound: false, count: 0 })
const inputId = useId()

/** Vietnamese keyboards write either "XOÁ" or "XÓA". */
const isConfirmed = computed(() => {
  const word = typed.value.trim().normalize('NFC').toLocaleUpperCase('vi')
  return word === 'XOÁ' || word === 'XÓA'
})

const message = computed(() => {
  const base =
    'Chỉ xoá trên máy này: sổ và cài đặt đang lưu ở đây, đồng thời đăng xuất. Không xoá gì trên máy chủ.'
  return unsynced.value.isBound ? `${base} Phần đã đồng bộ sẽ tải về khi bạn đăng nhập lại.` : base
})

const warning = computed(() => {
  const { isBound, count } = unsynced.value
  if (count === null) return 'Không kiểm tra được dữ liệu chưa đồng bộ. Có thể mất dữ liệu.'
  if (count === 0) return ''
  return isBound
    ? `${count} thay đổi chưa gửi lên máy chủ sẽ mất hẳn.`
    : `Sổ này chưa đồng bộ: ${count} mục chỉ có trên máy này sẽ mất hẳn. Nên xuất CSV trước (file CSV không gồm phần tiết kiệm).`
})

async function open(): Promise<void> {
  typed.value = ''
  unsynced.value = await readUnsynced()
  isOpen.value = true
}
</script>

<template>
  <button type="button" class="cell cell--danger" :disabled="isWiping" @click="open">
    <span class="cell__icon"><AppIcon name="trash" /></span>
    <span class="cell__body">
      <span class="cell__title">Xoá toàn bộ dữ liệu</span>
      <span class="cell__sub">{{ isWiping ? 'Đang xoá...' : 'Chỉ trên máy này' }}</span>
    </span>
  </button>
  <ConfirmDialog
    v-model:show="isOpen"
    title="Xoá dữ liệu trên máy này?"
    :message="message"
    confirm-label="Xoá trên máy này"
    :is-confirm-disabled="!isConfirmed"
    @confirm="wipe"
  >
    <p v-if="warning" class="wipe__warning" role="alert">{{ warning }}</p>
    <div class="field">
      <label class="field__label" :for="inputId">Gõ XOÁ để xác nhận</label>
      <input
        :id="inputId"
        v-model="typed"
        class="text-input"
        type="text"
        autocomplete="off"
        autocapitalize="characters"
      />
    </div>
  </ConfirmDialog>
</template>
