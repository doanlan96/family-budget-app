<template>
  <div class="report-skeleton" aria-busy="true" aria-label="Đang tải báo cáo">
    <div class="card report-card">
      <span class="skel report-skeleton__title" />
      <span class="skel report-skeleton__ring" />
      <span v-for="n in 3" :key="n" class="skel report-skeleton__row" />
    </div>
    <div class="card report-card">
      <span class="skel report-skeleton__title" />
      <span class="skel report-skeleton__plot" />
    </div>
  </div>
</template>
