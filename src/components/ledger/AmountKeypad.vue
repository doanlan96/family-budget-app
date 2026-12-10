<script setup lang="ts">
import type { AmountKey } from '@/domain/money'
import AppIcon from '../AppIcon.vue'

withDefaults(
  defineProps<{
    /** The Lưu key looks disabled until there is an amount; tapping it still explains why. */
    canSave: boolean
    isSaving?: boolean
    saveLabel?: string
  }>(),
  { isSaving: false, saveLabel: 'Lưu' },
)

const emit = defineEmits<{ key: [key: AmountKey]; save: [] }>()

const DIGITS: readonly AmountKey[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9']
</script>

<template>
  <div class="keypad" role="group" aria-label="Bàn phím số">
    <button
      v-for="digit in DIGITS"
      :key="digit"
      type="button"
      class="key"
      :data-k="digit"
      @click="emit('key', digit)"
    >
      {{ digit }}
    </button>
    <button
      type="button"
      class="key key--fn"
      data-k="back"
      aria-label="Xoá số cuối"
      @click="emit('key', 'backspace')"
    >
      <AppIcon name="backspace" />
    </button>
    <button type="button" class="key key--fn" data-k="000" @click="emit('key', '000')">000</button>
    <button type="button" class="key" data-k="0" @click="emit('key', '0')">0</button>
    <button
      type="button"
      class="key key--save"
      :class="{ 'is-busy': isSaving }"
      :aria-disabled="!canSave || isSaving"
      :aria-busy="isSaving"
      @click="emit('save')"
    >
      <AppIcon :name="isSaving ? 'sync' : 'check'" :class="{ spin: isSaving }" />
      <span>{{ saveLabel }}</span>
    </button>
  </div>
</template>
