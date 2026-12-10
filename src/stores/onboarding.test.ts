import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { savePendingInvite } from '@/components/account/invite'
import { MemoryRepository } from '@/data/memoryRepository'
import { createFakeClock, createIdSequence } from '@/test/ledgerFixtures'
import { useLedgerStore } from './ledger'
import { type EntryLocation, ONBOARDING_KEY, useOnboardingStore } from './onboarding'

const HOME: EntryLocation = { pathname: '/', search: '', hash: '' }

let repo: MemoryRepository

beforeEach(async () => {
  localStorage.clear()
  setActivePinia(createPinia())
  const { clock } = createFakeClock('2026-12-09T03:00:00.000Z')
  repo = new MemoryRepository({ clock, newId: createIdSequence('44444444-0000-4000-8000-') })
  await useLedgerStore().init({ repository: repo, clock, newId: createIdSequence() })
})

async function addRow(): Promise<string> {
  const ledger = useLedgerStore()
  const row = await ledger.addTransaction({
    kind: 'expense',
    amountVnd: 45000,
    categoryId: ledger.expenseCategories[0]?.id ?? '',
    occurredOn: '2026-01-05', // not the loaded month
    note: '',
  })
  return row.id
}

describe('first-run onboarding', () => {
  it('opens on a fresh install and, once finished, never again', async () => {
    const onboarding = useOnboardingStore()
    const started = onboarding.start(HOME)
    expect(onboarding.isChecking).toBe(true)
    await started
    expect(onboarding.isOpen).toBe(true)
    expect(localStorage.getItem(ONBOARDING_KEY)).toBeNull() // a reload midway shows it again

    onboarding.finish()
    expect(onboarding.isOpen).toBe(false)
    expect(onboarding.isInstallHintDue).toBe(true)
    await onboarding.start(HOME)
    expect(onboarding.isOpen).toBe(false)
  })

  it('stays away from a book with transactions, even deleted ones in another month', async () => {
    const id = await addRow()
    await useLedgerStore().deleteTransaction(id)
    const onboarding = useOnboardingStore()
    await onboarding.start(HOME)
    expect(onboarding.state).toBe('closed')
    expect(localStorage.getItem(ONBOARDING_KEY)).toBe('done')
  })

  it('stays away from a device bound to an account', async () => {
    await repo.setBinding({ userId: 'u1', householdId: 'h1', isDone: true })
    const onboarding = useOnboardingStore()
    await onboarding.start(HOME)
    expect(onboarding.state).toBe('closed')
  })

  it.each([
    { pathname: '/invite', search: '', hash: '#abc123' },
    { pathname: '/login', search: '', hash: '' },
    { pathname: '/signup', search: '', hash: '' },
    { pathname: '/', search: '?code=abc', hash: '' },
    { pathname: '/', search: '', hash: '#access_token=x&type=signup' },
  ])('never covers an invite or login link ($pathname$search$hash)', async (entry) => {
    const onboarding = useOnboardingStore()
    await onboarding.start(entry)
    expect(onboarding.state).toBe('closed')
    // nor the next, ordinary opening: this person came for the account
    await onboarding.start(HOME)
    expect(onboarding.state).toBe('closed')
  })

  it('waits for a normal opening after another deep link', async () => {
    const onboarding = useOnboardingStore()
    await onboarding.start({ pathname: '/add', search: '', hash: '' })
    expect(onboarding.state).toBe('closed')
    await onboarding.start(HOME)
    expect(onboarding.isOpen).toBe(true)
  })

  it('stays away while an invite is waiting to be used', async () => {
    savePendingInvite('abc123')
    const onboarding = useOnboardingStore()
    await onboarding.start(HOME)
    expect(onboarding.state).toBe('closed')
  })
})
