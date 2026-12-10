<script setup lang="ts">
defineProps<{ title: string; text: string }>()
</script>

<template>
  <div class="ledger-empty">
    <svg class="ledger-empty__art" viewBox="0 0 120 96" aria-hidden="true" focusable="false">
      <rect class="art-page" x="22" y="10" width="68" height="78" rx="10" />
      <rect class="art-line" x="34" y="28" width="44" height="5" rx="2.5" />
      <rect class="art-line" x="34" y="42" width="32" height="5" rx="2.5" />
      <rect class="art-line" x="34" y="56" width="38" height="5" rx="2.5" />
      <circle class="art-coin" cx="86" cy="68" r="20" />
      <path class="art-plus" d="M86 60v16M78 68h16" />
    </svg>
    <h2 class="ledger-empty__title">{{ title }}</h2>
    <p class="ledger-empty__text">{{ text }}</p>
    <slot />
  </div>
</template>
