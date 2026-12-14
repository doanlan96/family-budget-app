<script setup lang="ts">
import { ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import EmptyState from '@/components/ledger/EmptyState.vue'
import ToastHost from '@/components/ledger/ToastHost.vue'
import { showToast } from '@/components/ledger/useToast'
import ScreenLayout from '@/components/ScreenLayout.vue'
import GoalRow from '@/components/savings/GoalRow.vue'
import OpeningSheet from '@/components/savings/OpeningSheet.vue'
import SavingsTotalCard from '@/components/savings/SavingsTotalCard.vue'
import SavingsTrendCard from '@/components/savings/SavingsTrendCard.vue'
import { useSavingsScreen } from '@/components/savings/useSavingsScreen'
import type { IsoDate } from '@/data/types'

const { savings, isFailed, retry, todayDate } = useSavingsScreen()

const isOpeningOpen = ref(false)
const sheetToday = ref<IsoDate>('')

function editOpening(): void {
  sheetToday.value = todayDate()
  isOpeningOpen.value = true
}
</script>

<template>
  <ScreenLayout title="Tiết kiệm">
    <EmptyState v-if="isFailed" title="Chưa xem được tiết kiệm" :text="savings.error ?? ''">
      <button type="button" class="btn btn--primary" @click="retry">
        <AppIcon name="sync" />
        Thử lại
      </button>
    </EmptyState>

    <div
      v-else-if="!savings.ready"
      class="savings-skeleton"
      aria-busy="true"
      aria-label="Đang tải tiết kiệm"
    >
      <div class="card savings-skeleton__card">
        <span class="skel skel--line" />
        <span class="skel skel--big" />
        <span class="skel skel--bar" />
      </div>
      <div class="card savings-skeleton__card">
        <span v-for="n in 2" :key="n" class="skel skel--row" />
      </div>
    </div>

    <template v-else>
      <p v-if="savings.error" class="ledger-alert" role="alert">
        <AppIcon name="alert" />
        <span class="ledger-alert__text">{{ savings.error }}</span>
      </p>

      <section
        v-if="!savings.opening"
        class="card savings-invite"
        aria-labelledby="savings-invite-title"
      >
        <h2 id="savings-invite-title" class="savings-invite__title">
          Cả nhà đang có bao nhiêu tiền?
        </h2>
        <p class="savings-invite__text">
          Nhập số tiền đang có vào một ngày (tiền mặt và trong ngân hàng). Từ ngày đó, Sổ Nhà cộng
          thu, trừ chi để ra số hiện có. Khi chưa nhập, con số bên dưới chỉ tính từ các khoản đã
          ghi.
        </p>
        <button type="button" class="btn btn--primary btn--block" @click="editOpening">
          Đặt số tiền ban đầu
        </button>
      </section>

      <SavingsTotalCard
        :total="savings.total"
        :unallocated="savings.unallocated"
        :goals="savings.goals"
        :opening="savings.opening"
        @edit-opening="editOpening"
      />

      <h2 class="section-title">Mục tiêu</h2>
      <ul v-if="savings.goals.length > 0" class="card rows">
        <GoalRow v-for="goal in savings.goals" :key="goal.id" :goal="goal" />
      </ul>
      <p v-else class="card savings-none">
        Chưa có mục tiêu nào. Tạo một mục tiêu như "Du lịch" hay "Quỹ khẩn cấp" để dành riêng một
        phần tiền.
      </p>
      <p class="footnote">Gửi tiền vào mục tiêu không tính là chi tiêu, tổng để dành không đổi.</p>
      <RouterLink :to="{ name: 'savings-goal-new' }" class="btn btn--primary btn--block savings-add">
        <AppIcon name="plus" />
        Thêm mục tiêu
      </RouterLink>

      <SavingsTrendCard v-if="savings.monthly.length > 0" :months="savings.monthly" />
    </template>

    <OpeningSheet
      v-model:show="isOpeningOpen"
      :opening="savings.opening"
      :today="sheetToday"
      @done="showToast"
    />
    <ToastHost />
  </ScreenLayout>
</template>
