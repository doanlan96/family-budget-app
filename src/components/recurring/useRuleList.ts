import { computed, ref } from 'vue'
import { toDataError } from '@/data/errors'
import type { IsoDate, RecurringRule, Uuid } from '@/data/types'
import { compareIso, today } from '@/domain/dates'
import { nextRun } from '@/domain/recurrence'
import { useLedgerStore } from '@/stores/ledger'
import { useRecurringStore } from '@/stores/recurring'

export interface RuleListItem {
  rule: RecurringRule
  nextDate: IsoDate | null
}

/** State and actions of the rule list: sorted rows, the on/off switch, and its confirmation. */
export function useRuleList() {
  const ledger = useLedgerStore()
  const recurring = useRecurringStore()

  const busyId = ref<Uuid | null>(null)
  const actionError = ref<string | null>(null)
  /** Rule the person is switching back on while occurrences are due: waits for a confirmation. */
  const reenable = ref<{ rule: RecurringRule; missing: number } | null>(null)
  const isReenableOpen = computed({
    get: () => reenable.value !== null,
    set: (open: boolean) => {
      if (!open) reenable.value = null
    },
  })

  const todayDate = computed<IsoDate>(() => (ledger.ready ? today(ledger.getClock()) : today()))

  /** Active rules by next date, then switched-off ones by title. */
  const items = computed<RuleListItem[]>(() => {
    const list = ledger.rules.map((rule) => ({
      rule,
      nextDate: nextRun(rule, todayDate.value),
    }))
    return list.sort((a, b) => {
      if (a.rule.active !== b.rule.active) return a.rule.active ? -1 : 1
      if (a.nextDate !== b.nextDate) {
        if (a.nextDate === null) return 1
        if (b.nextDate === null) return -1
        return compareIso(a.nextDate, b.nextDate)
      }
      return a.rule.note.localeCompare(b.rule.note, 'vi')
    })
  })

  async function applyActive(rule: RecurringRule, active: boolean): Promise<void> {
    busyId.value = rule.id
    actionError.value = null
    try {
      await ledger.setRuleActive(rule.id, active)
      if (active) await recurring.runDue()
    } catch (cause) {
      actionError.value = toDataError(cause).message
    } finally {
      busyId.value = null
      reenable.value = null
    }
  }

  async function toggle(rule: RecurringRule): Promise<void> {
    if (busyId.value !== null) return
    if (rule.active) {
      await applyActive(rule, false)
      return
    }
    const missing = await recurring.countMissing(rule, rule.id)
    if (missing > 0) {
      reenable.value = { rule, missing }
      return
    }
    await applyActive(rule, true)
  }

  function confirmReenable(): Promise<void> {
    const pending = reenable.value
    return pending ? applyActive(pending.rule, true) : Promise.resolve()
  }

  return {
    items,
    todayDate,
    busyId,
    actionError,
    reenable,
    isReenableOpen,
    toggle,
    confirmReenable,
  }
}
