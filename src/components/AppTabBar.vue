<script setup lang="ts">
import { useRoute } from 'vue-router'
import { ADD_ROUTE, TABS_LEFT, TABS_RIGHT } from '@/router/tabs'
import AppIcon from './AppIcon.vue'

const route = useRoute()
</script>

<template>
  <nav class="tabbar" aria-label="Điều hướng chính">
    <RouterLink
      v-for="tab in TABS_LEFT"
      :key="tab.id"
      :to="tab.to"
      class="tab"
      :class="{ 'is-active': route.meta.tab === tab.id }"
      :aria-current="route.meta.tab === tab.id ? 'page' : undefined"
    >
      <AppIcon :name="tab.icon" />
      <span>{{ tab.label }}</span>
    </RouterLink>
    <RouterLink :to="ADD_ROUTE" class="tab-add" aria-label="Thêm giao dịch">
      <AppIcon name="plus" />
    </RouterLink>
    <RouterLink
      v-for="tab in TABS_RIGHT"
      :key="tab.id"
      :to="tab.to"
      class="tab"
      :class="{ 'is-active': route.meta.tab === tab.id }"
      :aria-current="route.meta.tab === tab.id ? 'page' : undefined"
    >
      <AppIcon :name="tab.icon" />
      <span>{{ tab.label }}</span>
    </RouterLink>
  </nav>
</template>
