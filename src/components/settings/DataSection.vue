<script setup lang="ts">
import AppIcon from '@/components/AppIcon.vue'
import { useCsvExport } from '@/composables/useCsvExport'

const { isExporting, exportCsv } = useCsvExport()
</script>

<template>
  <h2 class="section-title">Dữ liệu</h2>
  <div class="card cells">
    <button type="button" class="cell" :disabled="isExporting" @click="exportCsv">
      <span class="cell__icon"><AppIcon name="download" /></span>
      <span class="cell__body">
        <span class="cell__title">Xuất CSV</span>
        <span class="cell__sub">{{ isExporting ? 'Đang xuất...' : 'Sao lưu toàn bộ giao dịch' }}</span>
      </span>
    </button>
  </div>
</template>
