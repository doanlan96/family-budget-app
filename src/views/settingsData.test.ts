import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  type AccountWorld,
  createAccountWorld,
  disposeAccountWorld,
  mountApp,
  PASSWORD,
  waitFor,
} from '@/components/account/accountTestKit'
import { dismissToast, useToast } from '@/components/ledger/useToast'
import { makeTransaction } from '@/test/ledgerFixtures'

let account: AccountWorld
let view: VueWrapper

async function open(): Promise<void> {
  account = await createAccountWorld()
  ;({ view } = await mountApp(account, '/settings'))
}

afterEach(async () => {
  view.unmount()
  dismissToast()
  await disposeAccountWorld(account)
})

function cell(title: string): ReturnType<VueWrapper['get']> {
  const found = view.findAll('button.cell').find((b) => b.text().includes(title))
  if (!found) throw new Error(`no cell ${title}`)
  return found
}

function confirmButton(): ReturnType<VueWrapper['get']> {
  return view.get('.confirm__btn--danger')
}

async function addTransaction(note: string): Promise<void> {
  const category = account.ledger.expenseCategories[0]?.id ?? ''
  await account.ledger.addTransaction(makeTransaction(category, { note }))
  await flushPromises()
}

async function signInLan(): Promise<void> {
  await account.auth.signUp({ email: 'lan@example.com', password: PASSWORD, displayName: 'Lan' })
  await account.auth.createHousehold('Nhà Lan')
  await flushPromises()
}

describe('Xuất CSV', () => {
  it('shares one file with every transaction and the real author name', async () => {
    await open()
    await signInLan()
    await addTransaction('=cmd')
    const files: File[] = []
    vi.stubGlobal('navigator', {
      onLine: true,
      canShare: () => true,
      share: async (data: { files: File[] }) => {
        files.push(...data.files)
      },
    })
    await cell('Xuất CSV').trigger('click')
    await waitFor(() => expect(files).toHaveLength(1))
    expect(files[0]?.name).toMatch(/^so-nha-\d{4}-\d{2}-\d{2}\.csv$/)
    const text = await files[0]?.text()
    expect(text).toContain(`"'=cmd","Lan"`)
    expect(useToast().toast.value?.message).toBe('Đã xuất 1 giao dịch')
  })

  it('says so when there is nothing to export', async () => {
    await open()
    await cell('Xuất CSV').trigger('click')
    await waitFor(() =>
      expect(useToast().toast.value?.message).toBe('Chưa có giao dịch nào để xuất'),
    )
  })
})

describe('Xoá toàn bộ dữ liệu', () => {
  async function openDialog(): Promise<void> {
    await cell('Xoá toàn bộ dữ liệu').trigger('click')
    await flushPromises()
  }

  it('is enabled only by typing XOÁ, in either tone placement', async () => {
    await open()
    await openDialog()
    const input = view.get('.confirm input')
    for (const [value, isDisabled] of [
      ['', true],
      ['XOA', true],
      ['xoá', false],
      [' XÓA ', false],
      ['xoá'.normalize('NFD'), false],
    ] as const) {
      await input.setValue(value)
      expect(confirmButton().attributes('disabled') !== undefined).toBe(isDisabled)
    }
  })

  it('warns about entries that exist only on this device', async () => {
    await open()
    await addTransaction('chưa gửi')
    await openDialog()
    expect(view.get('.wipe__warning').text()).toContain('1 mục chỉ có trên máy này')
    expect(view.get('.confirm__msg').text()).toContain('Không xoá gì trên máy chủ')
  })

  it('does not claim nothing is lost when the local database could not be opened', async () => {
    await open()
    // What the memory fallback reports: the store in use is not the one on disk.
    account.ledger.persistent = false
    await openDialog()
    expect(view.get('.wipe__warning').text()).toContain('Không kiểm tra được')
  })

  it('warns about changes the server does not have yet', async () => {
    await open()
    await signInLan()
    // The account kit keeps its binding apart from the data; the app stores them together.
    await account.repo.setBinding({ userId: 'u', householdId: 'h', isDone: true })
    await waitFor(() => expect(account.sync.pending).toBe(0))
    account.remote.isOffline = true
    account.env.setOnline(false)
    await addTransaction('offline')
    await openDialog()
    expect(view.get('.wipe__warning').text()).toContain('1 thay đổi chưa gửi')
  })

  it('signs out, clears storage and reloads, without deleting anything on the server', async () => {
    await open()
    await signInLan()
    await addTransaction('giữ trên máy chủ')
    const household = account.auth.household?.id ?? ''
    await waitFor(() =>
      expect(account.world.server.rows('transactions', household)).toHaveLength(1),
    )
    const onServer = account.world.server.rows('transactions', household)
    const replace = vi.spyOn(window.location, 'replace').mockImplementation(() => undefined)
    localStorage.setItem('sonha.prefs', '{}')

    await openDialog()
    await view.get('.confirm input').setValue('XOÁ')
    await confirmButton().trigger('click')

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'))
    expect(account.remote.callsOf('signOut')).toHaveLength(1)
    expect(localStorage.length).toBe(0)
    expect(account.world.server.rows('transactions', household)).toEqual(onServer)
  })
})
