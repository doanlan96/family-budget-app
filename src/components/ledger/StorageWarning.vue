<script setup lang="ts">
import { computed } from 'vue'
import { useLedgerStore } from '@/stores/ledger'
import { usePreferencesStore } from '@/stores/preferences'
import AppIcon from '../AppIcon.vue'

const ledger = useLedgerStore()
const prefs = usePreferencesStore()

/** Only once the ledger has opened: before that `persistent` is still its optimistic default. */
const isVisible = computed(
  () => ledger.ready && !ledger.persistent && !prefs.storageWarningDismissed,
)
</script>

<template>
  <section v-if="isVisible" class="storage-warning" aria-labelledby="storage-warning-title">
    <span class="storage-warning__icon"><AppIcon name="alert" /></span>
    <div class="storage-warning__body">
      <h2 id="storage-warning-title" class="storage-warning__title">Dữ liệu chỉ lưu tạm</h2>
      <p class="storage-warning__text">
        Trình duyệt đang không cho lưu lâu dài (thường do chế độ riêng tư), nên các khoản bạn nhập
        sẽ mất khi đóng tab. Hãy mở Sổ Nhà ở cửa sổ thường, hoặc cài vào Màn hình chính.
      </p>
    </div>
    <button
      type="button"
      class="icon-btn storage-warning__close"
      aria-label="Ẩn lời nhắc"
      @click="prefs.dismissStorageWarning()"
    >
      <AppIcon name="close" />
    </button>
  </section>
</template>
