<script setup lang="ts">
import { computed, useId } from 'vue'
import AppIcon from '../AppIcon.vue'

const props = withDefaults(defineProps<{ max?: number; warnAt?: number }>(), {
  max: 200,
  warnAt: 160,
})

const model = defineModel<string>({ required: true })
const inputId = useId()
const length = computed(() => model.value.length)
const isNearLimit = computed(() => length.value >= props.warnAt)
</script>

<template>
  <div class="add-note" :class="{ 'is-near-limit': isNearLimit }">
    <AppIcon name="note" />
    <label :for="inputId" class="sr-only">Ghi chú</label>
    <input
      :id="inputId"
      v-model="model"
      class="add-note__input"
      type="text"
      :maxlength="max"
      placeholder="Thêm ghi chú (không bắt buộc)"
      enterkeyhint="done"
      autocomplete="off"
    />
    <span v-if="isNearLimit" class="add-note__count money" role="status" aria-live="polite">
      {{ length }}/{{ max }}
    </span>
  </div>
</template>
