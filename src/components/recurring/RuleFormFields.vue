<script setup lang="ts">
import { computed, useId } from 'vue'
import SegmentedControl, { type SegmentOption } from '@/components/SegmentedControl.vue'
import type { Category, Frequency, IsoDate, Kind } from '@/data/types'
import { formatDayLabel } from '@/domain/dates'
import RuleCategoryChip from './RuleCategoryChip.vue'
import RuleSwitch from './RuleSwitch.vue'
import { type DraftErrors, groupDigits, type RuleDraft } from './ruleForm'

const props = defineProps<{
  /** Categories of the draft's kind the person may pick (deleted ones are not offered). */
  categories: readonly Category[]
  errors: DraftErrors
  todayDate: IsoDate
  /** The next dates the rule will run on, computed by the parent. */
  preview: readonly IsoDate[]
}>()

const draft = defineModel<RuleDraft>('draft', { required: true })
const uid = useId()

const KIND_OPTIONS: readonly SegmentOption<Kind>[] = [
  { value: 'expense', label: 'Chi' },
  { value: 'income', label: 'Thu' },
]
const FREQUENCY_OPTIONS: readonly SegmentOption<Frequency>[] = [
  { value: 'weekly', label: 'Tuần' },
  { value: 'monthly', label: 'Tháng' },
  { value: 'yearly', label: 'Năm' },
]

const kindModel = computed({
  get: () => draft.value.kind,
  set: (kind: Kind) => change({ kind }),
})
const frequencyModel = computed({
  get: () => draft.value.frequency,
  set: (frequency: Frequency) => change({ frequency }),
})

function change(patch: Partial<RuleDraft>): void {
  draft.value = { ...draft.value, ...patch }
}

function onAmountInput(event: Event): void {
  const input = event.target as HTMLInputElement
  const digits = input.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 12)
  const text = groupDigits(digits)
  // Keep the visible value in step with the model even when the model value did not change.
  input.value = text
  change({ amountText: text })
}

function onText(field: 'note' | 'startOn' | 'endOn', event: Event): void {
  change({ [field]: (event.target as HTMLInputElement).value })
}

function ids(name: string): string {
  return `${uid}-${name}`
}
</script>

<template>
  <div class="rec-form">
    <SegmentedControl v-model="kindModel" :options="KIND_OPTIONS" label="Loại khoản" />

    <div class="rec-field">
      <label class="rec-field__label" :for="ids('amount')">Số tiền</label>
      <span class="rec-input-wrap">
        <input
          :id="ids('amount')"
          class="rec-input rec-input--money money"
          :class="{ 'is-error': errors.amount }"
          type="text"
          inputmode="numeric"
          autocomplete="off"
          placeholder="0"
          :value="draft.amountText"
          :aria-invalid="errors.amount ? 'true' : undefined"
          :aria-describedby="errors.amount ? ids('amount-error') : undefined"
          @input="onAmountInput"
        >
        <span class="rec-input-suffix" aria-hidden="true">₫</span>
      </span>
      <p v-if="errors.amount" :id="ids('amount-error')" class="rec-error" role="alert">
        {{ errors.amount }}
      </p>
    </div>

    <div class="rec-field">
      <span :id="ids('category')" class="rec-field__label">Danh mục</span>
      <div
        class="rec-cats"
        role="radiogroup"
        :aria-labelledby="ids('category')"
        :aria-describedby="errors.category ? ids('category-error') : undefined"
      >
        <button
          v-for="category in categories"
          :key="category.id"
          type="button"
          class="rec-cat"
          :class="{ 'is-on': category.id === draft.categoryId }"
          role="radio"
          :aria-checked="category.id === draft.categoryId"
          @click="change({ categoryId: category.id })"
        >
          <RuleCategoryChip :icon="category.icon" :color="category.color" :name="category.name" />
          {{ category.name }}
        </button>
      </div>
      <p v-if="errors.category" :id="ids('category-error')" class="rec-error" role="alert">
        {{ errors.category }}
      </p>
    </div>

    <div class="rec-field">
      <span class="rec-field__label">Lặp lại</span>
      <SegmentedControl v-model="frequencyModel" :options="FREQUENCY_OPTIONS" label="Tần suất" />
    </div>

    <div class="rec-field">
      <label class="rec-field__label" :for="ids('start')">Bắt đầu từ</label>
      <input
        :id="ids('start')"
        class="rec-input"
        :class="{ 'is-error': errors.startOn }"
        type="date"
        :value="draft.startOn"
        :aria-invalid="errors.startOn ? 'true' : undefined"
        :aria-describedby="errors.startOn ? ids('start-error') : undefined"
        @input="onText('startOn', $event)"
      >
      <p v-if="errors.startOn" :id="ids('start-error')" class="rec-error" role="alert">
        {{ errors.startOn }}
      </p>
    </div>

    <div class="rec-field">
      <label class="rec-field__label" :for="ids('end')">Kết thúc (không bắt buộc)</label>
      <div class="rec-end">
        <input
          :id="ids('end')"
          class="rec-input"
          :class="{ 'is-error': errors.endOn }"
          type="date"
          :value="draft.endOn"
          :aria-invalid="errors.endOn ? 'true' : undefined"
          :aria-describedby="errors.endOn ? ids('end-error') : undefined"
          @input="onText('endOn', $event)"
        >
        <button
          v-if="draft.endOn !== ''"
          type="button"
          class="btn btn--plain btn--sm"
          @click="change({ endOn: '' })"
        >
          Bỏ ngày kết thúc
        </button>
      </div>
      <p v-if="errors.endOn" :id="ids('end-error')" class="rec-error" role="alert">
        {{ errors.endOn }}
      </p>
    </div>

    <div class="rec-field">
      <label class="rec-field__label" :for="ids('note')">Ghi chú</label>
      <input
        :id="ids('note')"
        class="rec-input"
        :class="{ 'is-error': errors.note }"
        type="text"
        placeholder="Ví dụ: Tiền nhà"
        autocomplete="off"
        :value="draft.note"
        :aria-invalid="errors.note ? 'true' : undefined"
        :aria-describedby="errors.note ? ids('note-error') : undefined"
        @input="onText('note', $event)"
      >
      <p v-if="errors.note" :id="ids('note-error')" class="rec-error" role="alert">
        {{ errors.note }}
      </p>
    </div>

    <section class="rec-preview" aria-labelledby="rec-preview-title">
      <h2 id="rec-preview-title" class="rec-field__label">Các lần tới</h2>
      <ol v-if="preview.length > 0" class="rec-preview__list">
        <li v-for="date in preview" :key="date">{{ formatDayLabel(date, props.todayDate) }}</li>
      </ol>
      <p v-else class="rec-preview__empty">
        {{ draft.active ? 'Chưa có lần nào tới (khoản này đã kết thúc hoặc chưa hợp lệ).' : 'Đang tắt, sẽ không có lần nào.' }}
      </p>
    </section>

    <div class="rec-active">
      <span class="rec-active__text">
        <span class="rec-active__title">Đang bật</span>
        <span class="rec-active__sub">Tắt để tạm dừng, không mất cài đặt</span>
      </span>
      <RuleSwitch label="Đang bật" :is-on="draft.active" @toggle="change({ active: !draft.active })" />
    </div>
  </div>
</template>
