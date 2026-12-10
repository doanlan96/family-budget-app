<script setup lang="ts">
defineProps<{ email: string }>()
</script>

<template>
  <div class="account-notice">
    <div class="card account-notice__text" role="status">
      <h2 class="account-notice__title">Kiểm tra email của bạn</h2>
      <p>Link xác nhận đã được gửi tới {{ email }}. Mở link đó, rồi quay lại đăng nhập.</p>
    </div>
    <RouterLink to="/login" class="btn btn--primary btn--block">Tới trang đăng nhập</RouterLink>
  </div>
</template>
