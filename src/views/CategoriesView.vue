<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import CategoryChip from '@/components/ledger/CategoryChip.vue'
import EmptyState from '@/components/ledger/EmptyState.vue'
import { describeError } from '@/components/ledger/errors'
import LedgerScreen from '@/components/ledger/LedgerScreen.vue'
import ToastHost from '@/components/ledger/ToastHost.vue'
import { showToast } from '@/components/ledger/useToast'
import SegmentedControl, { type SegmentOption } from '@/components/SegmentedControl.vue'
import type { Category, Kind, Uuid } from '@/data/types'
import { useLedgerStore } from '@/stores/ledger'

const route = useRoute()
const router = useRouter()
const ledger = useLedgerStore()

const KINDS: readonly SegmentOption<Kind>[] = [
  { value: 'expense', label: 'Chi' },
  { value: 'income', label: 'Thu' },
]

/** The tab lives in the URL (`?type=income`) so coming back from the editor keeps it. */
const kind = computed<Kind>({
  get: () => (route.query.type === 'income' ? 'income' : 'expense'),
  set: (next) => {
    isReordering.value = false
    router.replace({ query: next === 'income' ? { type: 'income' } : {} })
  },
})

const ofKind = computed(() => ledger.categories.filter((c) => c.kind === kind.value))
const visible = computed(() => ofKind.value.filter((c) => !c.hidden))
const hidden = computed(() => ofKind.value.filter((c) => c.hidden))
const kindName = computed(() => (kind.value === 'income' ? 'thu' : 'chi'))

const isReordering = ref(false)
const announcement = ref('')

async function toggleHidden(category: Category): Promise<void> {
  const willHide = !category.hidden
  try {
    await ledger.setCategoryHidden(category.id, willHide)
    showToast(willHide ? `Đã ẩn ${category.name}` : `Đã hiện lại ${category.name}`, {
      action: {
        label: 'Hoàn tác',
        run: async () => {
          await ledger.setCategoryHidden(category.id, !willHide).catch((cause: unknown) => {
            showToast(describeError(cause).message, { kind: 'error' })
          })
        },
      },
    })
  } catch (cause) {
    showToast(describeError(cause).message, { kind: 'error' })
  }
}

async function move(category: Category, step: -1 | 1): Promise<void> {
  const order: Uuid[] = visible.value.map((c) => c.id)
  const from = order.indexOf(category.id)
  const to = from + step
  if (from < 0 || to < 0 || to >= order.length) return
  order.splice(to, 0, ...order.splice(from, 1))
  try {
    await ledger.reorderCategories(kind.value, [...order, ...hidden.value.map((c) => c.id)])
    announcement.value = `${category.name} đã chuyển lên vị trí ${to + 1} trên ${order.length}`
    await nextTick()
    keepFocus(category.id, step)
  } catch (cause) {
    showToast(describeError(cause).message, { kind: 'error' })
  }
}

/** The pressed button becomes disabled at either end of the list: hand focus to its twin. */
function keepFocus(id: Uuid, step: -1 | 1): void {
  const same = document.getElementById(`${step === -1 ? 'up' : 'down'}-${id}`)
  const other = document.getElementById(`${step === -1 ? 'down' : 'up'}-${id}`)
  const target = same && !(same as HTMLButtonElement).disabled ? same : other
  target?.focus()
}
</script>

<template>
  <LedgerScreen title="Danh mục" back-to="/settings">
    <div class="cats-toolbar">
      <SegmentedControl v-model="kind" :options="KINDS" label="Loại danh mục" />
    </div>

    <ul v-if="!ledger.ready" class="card rows" aria-busy="true" aria-label="Đang tải">
      <li v-for="n in 5" :key="n" class="cat-row cat-row--skel">
        <span class="skel skel--chip" />
        <span class="skel skel--line" />
      </li>
    </ul>

    <EmptyState
      v-else-if="ofKind.length === 0"
      :title="`Chưa có danh mục ${kindName}`"
      text="Thêm một danh mục để bắt đầu ghi giao dịch."
    />

    <template v-else>
      <div class="cats-head">
        <h2 class="section-title">Đang dùng</h2>
        <button
          v-if="visible.length > 1"
          type="button"
          class="btn btn--plain btn--sm cats-head__btn"
          :aria-pressed="isReordering"
          @click="isReordering = !isReordering"
        >
          {{ isReordering ? 'Xong' : 'Sắp xếp' }}
        </button>
      </div>
      <p class="sr-only" role="status" aria-live="polite">{{ announcement }}</p>
      <p v-if="visible.length === 0" class="footnote">Tất cả danh mục {{ kindName }} đang ẩn.</p>
      <ul v-else class="card rows">
        <li v-for="(category, index) in visible" :key="category.id" class="cat-row">
          <RouterLink
            class="cat-row__main"
            :to="{ name: 'category-edit', params: { id: category.id } }"
          >
            <CategoryChip :icon="category.icon" :color="category.color" />
            <span class="cat-row__name">{{ category.name }}</span>
          </RouterLink>
          <template v-if="isReordering">
            <button
              :id="`up-${category.id}`"
              type="button"
              class="icon-btn"
              :aria-label="`Chuyển ${category.name} lên`"
              :disabled="index === 0"
              @click="move(category, -1)"
            >
              <AppIcon name="chevU" />
            </button>
            <button
              :id="`down-${category.id}`"
              type="button"
              class="icon-btn"
              :aria-label="`Chuyển ${category.name} xuống`"
              :disabled="index === visible.length - 1"
              @click="move(category, 1)"
            >
              <AppIcon name="chevD" />
            </button>
          </template>
          <button
            v-else
            type="button"
            class="icon-btn"
            :aria-label="`Ẩn ${category.name}`"
            @click="toggleHidden(category)"
          >
            <AppIcon name="eye" />
          </button>
        </li>
      </ul>

      <template v-if="hidden.length > 0">
        <h2 class="section-title">Đã ẩn</h2>
        <ul class="card rows">
          <li v-for="category in hidden" :key="category.id" class="cat-row is-dim">
            <RouterLink
              class="cat-row__main"
              :to="{ name: 'category-edit', params: { id: category.id } }"
            >
              <CategoryChip :icon="category.icon" :color="category.color" />
              <span class="cat-row__text">
                <span class="cat-row__name">{{ category.name }}</span>
                <span class="cat-row__sub">Đang ẩn</span>
              </span>
            </RouterLink>
            <button
              type="button"
              class="icon-btn"
              :aria-label="`Hiện lại ${category.name}`"
              @click="toggleHidden(category)"
            >
              <AppIcon name="eyeOff" />
            </button>
          </li>
        </ul>
        <p class="footnote">
          Danh mục đã ẩn không hiện khi thêm giao dịch, nhưng các giao dịch cũ vẫn giữ nguyên.
        </p>
      </template>
    </template>

    <template #footer>
      <RouterLink
        class="btn btn--primary btn--block"
        :to="{ name: 'category-new', query: { type: kind } }"
      >
        <AppIcon name="plus" />
        Thêm danh mục {{ kindName }}
      </RouterLink>
    </template>
    <ToastHost />
  </LedgerScreen>
</template>
