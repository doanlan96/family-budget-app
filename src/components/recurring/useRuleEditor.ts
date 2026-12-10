import { computed, type Ref, ref, watch } from 'vue'
import { useBackNavigation } from '@/composables/useBackNavigation'
import { toDataError } from '@/data/errors'
import type { Category, IsoDate, Kind } from '@/data/types'
import { formatDayLabel, today } from '@/domain/dates'
import { nextRuns } from '@/domain/recurrence'
import { useLedgerStore } from '@/stores/ledger'
import { useRecurringStore } from '@/stores/recurring'
import {
  type DraftErrors,
  draftFromRule,
  emptyDraft,
  previewAfter,
  type RuleDraft,
  toRuleInput,
  validateDraft,
} from './ruleForm'

const PREVIEW_COUNT = 3
const LIST_ROUTE = '/recurring'

/** State and actions of the add / edit rule screen; the view only renders it. */
export function useRuleEditor(options: { ruleId: Ref<string | null>; initialKind: Kind }) {
  const ledger = useLedgerStore()
  const recurring = useRecurringStore()
  const goBack = useBackNavigation(LIST_ROUTE)

  const draft = ref<RuleDraft | null>(null)
  const isSubmitted = ref(false)
  const isSaving = ref(false)
  const saveError = ref<string | null>(null)
  const missingCount = ref(0)
  const isPastConfirmOpen = ref(false)
  const isDeleteOpen = ref(false)

  const todayDate = computed<IsoDate>(() => (ledger.ready ? today(ledger.getClock()) : today()))
  const isNew = computed(() => options.ruleId.value === null)
  const isNotFound = computed(
    () =>
      ledger.ready &&
      options.ruleId.value !== null &&
      !ledger.rules.some((rule) => rule.id === options.ruleId.value),
  )

  /** Categories the person may pick: the draft's kind, not hidden (the current one always stays). */
  const categories = computed<Category[]>(() => {
    const current = draft.value
    if (!current) return []
    return ledger.categories.filter(
      (category) =>
        category.kind === current.kind && (!category.hidden || category.id === current.categoryId),
    )
  })

  const liveErrors = computed<DraftErrors>(() =>
    draft.value
      ? validateDraft(draft.value, { todayDate: todayDate.value, categories: categories.value })
      : {},
  )
  const errors = computed<DraftErrors>(() => (isSubmitted.value ? liveErrors.value : {}))

  const preview = computed<IsoDate[]>(() => {
    const current = draft.value
    if (!current?.active || liveErrors.value.startOn || liveErrors.value.endOn) return []
    return nextRuns(
      {
        frequency: current.frequency,
        startOn: current.startOn,
        endOn: current.endOn || null,
        active: true,
      },
      previewAfter(todayDate.value),
      PREVIEW_COUNT,
    )
  })

  function firstCategoryId(kind: Kind): string | null {
    return ledger.categories.find((c) => c.kind === kind && !c.hidden)?.id ?? null
  }

  function initDraft(): void {
    if (draft.value || !ledger.ready) return
    const id = options.ruleId.value
    if (id === null) {
      draft.value = emptyDraft({
        kind: options.initialKind,
        todayDate: todayDate.value,
        categoryId: firstCategoryId(options.initialKind),
      })
      return
    }
    const rule = ledger.rules.find((r) => r.id === id)
    if (rule) draft.value = draftFromRule(rule)
  }

  watch(() => ledger.ready, initDraft, { immediate: true })
  watch(() => ledger.rules, initDraft)

  // Switching Chi/Thu keeps everything typed but moves to a category of the new kind.
  const stopKindWatch = watch(
    () => draft.value?.kind,
    (kind) => {
      const current = draft.value
      if (!kind || !current) return
      if (categories.value.some((c) => c.id === current.categoryId)) return
      draft.value = { ...current, categoryId: firstCategoryId(kind) }
    },
  )

  async function commit(): Promise<void> {
    const current = draft.value
    if (!current || isSaving.value) return
    isSaving.value = true
    saveError.value = null
    try {
      await ledger.saveRule(toRuleInput(current))
      isPastConfirmOpen.value = false
      await recurring.runDue()
      goBack()
    } catch (cause) {
      isPastConfirmOpen.value = false
      saveError.value = toDataError(cause).message
    } finally {
      isSaving.value = false
    }
  }

  async function save(): Promise<void> {
    const current = draft.value
    if (!current || isSaving.value) return
    isSubmitted.value = true
    if (Object.keys(liveErrors.value).length > 0) return
    missingCount.value = current.active
      ? await recurring.countMissing(
          { frequency: current.frequency, startOn: current.startOn, endOn: current.endOn || null },
          current.id,
        )
      : 0
    if (missingCount.value > 0 && current.startOn < todayDate.value) {
      isPastConfirmOpen.value = true
      return
    }
    await commit()
  }

  async function confirmDelete(): Promise<void> {
    const current = draft.value
    if (!current?.id || isSaving.value) return
    isSaving.value = true
    try {
      await ledger.deleteRule(current.id)
      isDeleteOpen.value = false
      goBack()
    } catch (cause) {
      isDeleteOpen.value = false
      saveError.value = toDataError(cause).message
    } finally {
      isSaving.value = false
    }
  }

  const pastMessage = computed(() => {
    const start = draft.value?.startOn
    const when = start ? formatDayLabel(start, todayDate.value).toLowerCase() : ''
    return `Khoản này bắt đầu từ ${when}. Khi lưu, app sẽ thêm ngay ${missingCount.value} giao dịch đã đến hạn vào sổ.`
  })

  function dispose(): void {
    stopKindWatch()
  }

  return {
    draft,
    errors,
    preview,
    categories,
    todayDate,
    isNew,
    isNotFound,
    isSaving,
    saveError,
    missingCount,
    pastMessage,
    isPastConfirmOpen,
    isDeleteOpen,
    save,
    commit,
    confirmDelete,
    dispose,
  }
}
