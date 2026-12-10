<script setup lang="ts">
import { useRadioKeys } from '@/composables/useRadioKeys'
import AppIcon from '../AppIcon.vue'
import { ICON_LABELS, PICKABLE_ICONS } from './categoryIcons'

type PickableIcon = (typeof PICKABLE_ICONS)[number]

const model = defineModel<string>({ required: true })

const onKeydown = useRadioKeys<PickableIcon>({
  values: () => PICKABLE_ICONS,
  current: () =>
    (PICKABLE_ICONS as readonly string[]).includes(model.value)
      ? (model.value as PickableIcon)
      : PICKABLE_ICONS[0],
  select: (name) => {
    model.value = name
  },
})

function tabIndexOf(name: PickableIcon): 0 | -1 {
  const anchor = (PICKABLE_ICONS as readonly string[]).includes(model.value)
    ? model.value
    : PICKABLE_ICONS[0]
  return name === anchor ? 0 : -1
}
</script>

<template>
  <div class="card pickgrid" role="radiogroup" aria-label="Biểu tượng" @keydown="onKeydown">
    <button
      v-for="name in PICKABLE_ICONS"
      :key="name"
      type="button"
      class="pick"
      :class="{ 'is-on': model === name }"
      role="radio"
      :aria-checked="model === name"
      :aria-label="ICON_LABELS[name]"
      :tabindex="tabIndexOf(name)"
      @click="model = name"
    >
      <AppIcon :name="name" />
    </button>
  </div>
</template>
