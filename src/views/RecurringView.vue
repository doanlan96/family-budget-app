<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import ConfirmSheet from '@/components/recurring/ConfirmSheet.vue'
import RuleRow from '@/components/recurring/RuleRow.vue'
import { useRuleList } from '@/components/recurring/useRuleList'
import ScreenLayout from '@/components/ScreenLayout.vue'
import { useLedgerStore } from '@/stores/ledger'
import { useRecurringStore } from '@/stores/recurring'

const ledger = useLedgerStore()
const recurring = useRecurringStore()
const { items, todayDate, busyId, actionError, reenable, isReenableOpen, toggle, confirmReenable } =
  useRuleList()

const errorMessage = computed(() => actionError.value ?? recurring.error ?? ledger.error)
const reenableMessage = computed(
  () =>
    `Trong lúc tắt, ${reenable.value?.missing ?? 0} kỳ đã đến hạn. Bật lại sẽ thêm ngay các giao dịch đó vào sổ.`,
)
</script>

<template>
  <ScreenLayout title="Giao dịch định kỳ" variant="push" back-to="/settings">
    <p v-if="recurring.notice" class="rec-notice" role="status">
      <span>{{ recurring.notice }}</span>
      <button type="button" class="btn btn--plain btn--sm" @click="recurring.dismissNotice()">
        Đã hiểu
      </button>
    </p>
    <p v-if="errorMessage" class="rec-alert" role="alert">{{ errorMessage }}</p>

    <div v-if="!ledger.ready" class="rec-skeleton" role="status" aria-label="Đang tải" />

    <div v-else-if="items.length === 0" class="rec-empty">
      <h2 class="rec-empty__title">Chưa có khoản định kỳ</h2>
      <p>Tiền nhà, internet, lương... thêm một lần, app tự ghi mỗi kỳ.</p>
    </div>

    <template v-else>
      <ul class="card rec-list">
        <RuleRow
          v-for="item in items"
          :key="item.rule.id"
          :rule="item.rule"
          :category="ledger.categoryById(item.rule.categoryId)"
          :next-date="item.nextDate"
          :today-date="todayDate"
          :issue="recurring.issueByRule.get(item.rule.id)"
          :is-busy="busyId === item.rule.id"
          @toggle="toggle(item.rule)"
        />
      </ul>
      <p class="footnote">
        Khoản định kỳ tự thêm vào sổ khi bạn mở app vào ngày đến hạn. Mỗi khoản chỉ được thêm một
        lần, dù cả hai đều mở app.
      </p>
    </template>

    <div v-if="ledger.ready" class="rec-actionbar">
      <RouterLink to="/recurring/new" class="btn btn--primary btn--block">
        <AppIcon name="plus" />
        Thêm khoản định kỳ
      </RouterLink>
    </div>

    <ConfirmSheet
      v-model:show="isReenableOpen"
      title="Bật lại khoản định kỳ?"
      :message="reenableMessage"
      confirm-label="Bật và thêm giao dịch"
      :is-busy="busyId !== null"
      @confirm="confirmReenable"
    />
  </ScreenLayout>
</template>
