<script setup lang="ts">
import { computed } from 'vue'
import type { IsoDate } from '@/data/types'
import { addDays } from '@/domain/dates'
import AppIcon from '../AppIcon.vue'
import { formatShortDate } from './format'

const props = defineProps<{ date: IsoDate; today: IsoDate }>()
const emit = defineEmits<{ pick: [date: IsoDate]; more: [] }>()

const yesterday = computed(() => addDays(props.today, -1))
const isToday = computed(() => props.date === props.today)
const isYesterday = computed(() => props.date === yesterday.value)
const isOther = computed(() => !isToday.value && !isYesterday.value)
</script>

<template>
  <div class="chips" role="radiogroup" aria-label="Ngày giao dịch">
    <button
      type="button"
      class="chipbtn"
      :class="{ 'is-on': isToday }"
      role="radio"
      :aria-checked="isToday"
      @click="emit('pick', today)"
    >
      Hôm nay
    </button>
    <button
      type="button"
      class="chipbtn"
      :class="{ 'is-on': isYesterday }"
      role="radio"
      :aria-checked="isYesterday"
      @click="emit('pick', yesterday)"
    >
      Hôm qua
    </button>
    <button
      type="button"
      class="chipbtn"
      :class="{ 'is-on': isOther }"
      role="radio"
      :aria-checked="isOther"
      aria-haspopup="dialog"
      @click="emit('more')"
    >
      <AppIcon name="calendar" />
      <span>{{ isOther ? formatShortDate(date) : 'Ngày khác' }}</span>
    </button>
  </div>
</template>
