import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createWebHistory, type Router, type RouterHistory } from 'vue-router'
import App from '@/App.vue'
import ConfirmDialog from '@/components/ledger/ConfirmDialog.vue'
import { dismissToast } from '@/components/ledger/useToast'
import { MemoryRepository } from '@/data/memoryRepository'
import type { Transaction } from '@/data/types'
import { createAppRouter } from '@/router'
import { useLedgerStore } from '@/stores/ledger'
import { type BrowserHistory, installBrowserHistory } from '@/test/browserHistory'
import { createFakeClock, createIdSequence } from '@/test/ledgerFixtures'
import { stubMatchMedia } from './recurringTestKit'

let browser: BrowserHistory
let history: RouterHistory
let router: Router
let wrapper: VueWrapper
let repo: MemoryRepository
let ledger: ReturnType<typeof useLedgerStore>

beforeEach(async () => {
  localStorage.clear()
  stubMatchMedia()
  browser = installBrowserHistory()
  const fake = createFakeClock('2026-12-09T03:00:00.000Z')
  repo = new MemoryRepository({
    clock: fake.clock,
    newId: createIdSequence('33333333-0000-4000-8000-'),
  })
  const pinia = createPinia()
  setActivePinia(pinia)
  ledger = useLedgerStore()
  await ledger.init({ repository: repo, clock: fake.clock, newId: createIdSequence() })
  history = createWebHistory()
  router = createAppRouter(history)
  await router.push('/')
  wrapper = mount(App, { attachTo: document.body, global: { plugins: [pinia, router] } })
  await settle()
})

afterEach(() => {
  wrapper.unmount()
  history.destroy()
  browser.restore()
  dismissToast()
  document.body.innerHTML = ''
})

/** Lets queued history traversals, the router and Vue finish. */
async function settle(): Promise<void> {
  for (let round = 0; round < 6; round += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0))
    await flushPromises()
  }
}

async function go(path: string): Promise<void> {
  await router.push(path)
  await settle()
}

async function press(key: string): Promise<void> {
  window.dispatchEvent(new KeyboardEvent('keydown', { key }))
  await settle()
}

async function closeScreen(): Promise<void> {
  await wrapper.get('[aria-label="Đóng"]').trigger('click')
  await settle()
}

async function browserBack(): Promise<void> {
  window.history.back()
  await settle()
}

async function save(): Promise<void> {
  await wrapper.get('.key--save').trigger('click')
  await settle()
}

function isAsking(): boolean {
  return wrapper.findComponent(ConfirmDialog).props('show') === true
}

async function answer(label: string): Promise<void> {
  const button = wrapper.findAll('.confirm__btn').find((b) => b.text() === label)
  if (!button) throw new Error(`no button ${label}`)
  await button.trigger('click')
  await settle()
}

async function rows(): Promise<Transaction[]> {
  return repo.listTransactions({ from: '2026-01-01', to: '2026-12-31' })
}

async function seed(): Promise<Transaction> {
  const row = await ledger.addTransaction({
    kind: 'expense',
    amountVnd: 45_000,
    categoryId: ledger.expenseCategories[0]?.id ?? '',
    occurredOn: '2026-12-08',
    note: 'Phở',
  })
  await settle()
  return row
}

async function openEdit(): Promise<Transaction> {
  const row = await seed()
  await go(`/transactions/${row.id}`)
  await go(`/transactions/${row.id}/edit`)
  return row
}

describe('Bỏ thay đổi? with web history', () => {
  const leaves = [
    ['the close button', closeScreen],
    ['browser back', browserBack],
  ] as const

  it.each(leaves)('stays open after %s, and Tiếp tục nhập saves exactly once', async (_, leave) => {
    await go('/add')
    await press('5')
    await leave()
    expect(isAsking()).toBe(true)
    expect(window.location.pathname).toBe('/add')
    expect(router.currentRoute.value.path).toBe('/add')

    await answer('Tiếp tục nhập')
    expect(isAsking()).toBe(false)
    expect(window.location.pathname).toBe('/add')
    await save()
    expect(window.location.pathname).toBe('/')
    expect(router.currentRoute.value.path).toBe('/')
    expect(await rows()).toHaveLength(1)
  })

  it.each(leaves)('Bỏ leaves the add screen after %s', async (_, leave) => {
    await go('/add')
    await press('5')
    await leave()
    await answer('Bỏ')
    expect(window.location.pathname).toBe('/')
    expect(router.currentRoute.value.path).toBe('/')
    expect(await rows()).toHaveLength(0)
  })

  it.each(leaves)('works the same in edit mode with %s', async (_, leave) => {
    const row = await openEdit()
    await press('0')
    await leave()
    expect(isAsking()).toBe(true)
    expect(window.location.pathname).toBe(`/transactions/${row.id}/edit`)

    await answer('Tiếp tục nhập')
    await leave()
    await answer('Bỏ')
    expect(window.location.pathname).toBe(`/transactions/${row.id}`)
    expect(router.currentRoute.value.path).toBe(`/transactions/${row.id}`)
    expect((await rows())[0]?.amountVnd).toBe(45_000)
  })
})

describe('editing a row that changed underneath', () => {
  it('never adds a row when the edited one was deleted, and says so', async () => {
    const row = await openEdit()
    await press('0')
    await repo.remove('transactions', row.id)
    await settle()
    await save()
    expect(await rows()).toHaveLength(0)
    expect(wrapper.text()).toContain('Giao dịch đã bị xoá')
    expect(wrapper.text()).not.toContain('Đã lưu thay đổi')
    // nothing left to protect: leaving does not ask
    await closeScreen()
    expect(isAsking()).toBe(false)
  })

  it('writes only what the person changed, keeping a synced change', async () => {
    const row = await openEdit()
    await repo.updateTransaction(row.id, { amountVnd: 99_000 })
    await settle()
    await wrapper.get('.add-note__input').setValue('Bún bò')
    await save()
    expect(await rows()).toMatchObject([{ amountVnd: 99_000, note: 'Bún bò' }])
  })

  it('updates the row when sync moved it to another month', async () => {
    const row = await openEdit()
    await repo.updateTransaction(row.id, { occurredOn: '2026-11-30' })
    await settle()
    await press('0')
    await save()
    expect(await rows()).toMatchObject([{ id: row.id, amountVnd: 450_000 }])
  })
})
