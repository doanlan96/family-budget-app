import { computed, type Ref, ref, watch } from 'vue'
import { useBackNavigation } from '@/composables/useBackNavigation'
import { toDataError } from '@/data/errors'
import type { Category, IsoDate, Kind, RecurringRule } from '@/data/types'
import { addDays, formatDayLabel, today } from '@/domain/dates'
import { nextRun, nextRuns } from '@/domain/recurrence'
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
import { isScheduleChanged } from './scheduleChange'

const PREVIEW_COUNT = 3
const LIST_ROUTE = '/recurring'
const NO_DATE_LEFT = 'Lịch mới không còn lần nào từ hôm nay. Hãy đổi ngày kết thúc.'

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
  /** Set when saving skips past dates: the first date the new schedule will produce. */
  const restartsOn = ref<IsoDate | null>(null)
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
    const rule = { ...scheduleOf(current), active: true }
    const stored = storedRule(current.id)
    const isRestarted =
      stored !== null && isScheduleChanged(rule, stored) && rule.startOn < todayDate.value
    const generateFrom = isRestarted ? todayDate.value : (stored?.generateFrom ?? null)
    return nextRuns({ ...rule, generateFrom }, previewAfter(todayDate.value), PREVIEW_COUNT)
  })

  function scheduleOf(current: RuleDraft) {
    return {
      frequency: current.frequency,
      startOn: current.startOn,
      endOn: current.endOn || null,
    }
  }

  function storedRule(id: string | null): RecurringRule | null {
    return ledger.rules.find((rule) => rule.id === id) ?? null
  }

  /** Whether saving this edit as typed would make `runDue` create occurrences before today. */
  async function wouldBackfill(current: RuleDraft): Promise<boolean> {
    const stored = storedRule(current.id)
    const schedule = scheduleOf(current)
    if (!stored || !isScheduleChanged(schedule, stored)) return false
    const yesterday = addDays(todayDate.value, -1)
    const endOn = schedule.endOn !== null && schedule.endOn < yesterday ? schedule.endOn : yesterday
    return (await recurring.countMissing({ ...schedule, endOn }, current.id)) > 0
  }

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
      const input = toRuleInput(current)
      await ledger.saveRule(
        restartsOn.value === null ? input : { ...input, generateFrom: todayDate.value },
      )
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
    restartsOn.value = null
    saveError.value = null
    const schedule = scheduleOf(current)
    if (await wouldBackfill(current)) {
      const restarted = { ...schedule, active: true, generateFrom: todayDate.value }
      restartsOn.value = nextRun(restarted, addDays(todayDate.value, -1))
      if (restartsOn.value === null) {
        saveError.value = NO_DATE_LEFT
        return
      }
    }
    const generateFrom =
      restartsOn.value === null ? (storedRule(current.id)?.generateFrom ?? null) : todayDate.value
    missingCount.value = current.active
      ? await recurring.countMissing({ ...schedule, generateFrom }, current.id)
      : 0
    const isPastStart = missingCount.value > 0 && current.startOn < todayDate.value
    if (restartsOn.value !== null || isPastStart) {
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

  const confirmCopy = computed(() => {
    const count = missingCount.value
    const addLabel = `Lưu và thêm ${count} giao dịch`
    const dayText = (date: IsoDate) => formatDayLabel(date, todayDate.value).toLowerCase()
    if (restartsOn.value !== null) {
      const added = count > 0 ? ` Khi lưu, app sẽ thêm ngay ${count} giao dịch cho hôm nay.` : ''
      return {
        title: 'Lưu lịch mới?',
        message: `Đổi lịch không thêm lại các khoản trong quá khứ. App chỉ tạo giao dịch từ hôm nay trở đi, tính từ ${dayText(restartsOn.value)}.${added}`,
        confirmLabel: count > 0 ? addLabel : 'Lưu lịch mới',
      }
    }
    const start = draft.value?.startOn
    return {
      title: 'Thêm các khoản đã đến hạn?',
      message: `Khoản này bắt đầu từ ${start ? dayText(start) : ''}. Khi lưu, app sẽ thêm ngay ${count} giao dịch đã đến hạn vào sổ.`,
      confirmLabel: addLabel,
    }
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
    confirmCopy,
    isPastConfirmOpen,
    isDeleteOpen,
    save,
    commit,
    confirmDelete,
    dispose,
  }
}
