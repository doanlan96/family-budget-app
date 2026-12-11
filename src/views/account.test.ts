import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Router } from 'vue-router'
import {
  type AccountWorld,
  type AccountWorldOptions,
  createAccountWorld,
  createOwner,
  disposeAccountWorld,
  mountApp,
  PASSWORD,
  waitFor,
} from '@/components/account/accountTestKit'
import ConfirmDialog from '@/components/ledger/ConfirmDialog.vue'
import { dismissToast } from '@/components/ledger/useToast'

let account: AccountWorld
let view: VueWrapper
let router: Router

async function open(path: string, options: AccountWorldOptions = {}): Promise<void> {
  account = await createAccountWorld(options)
  await visit(path)
}

async function visit(path: string): Promise<void> {
  ;({ view, router } = await mountApp(account, path))
}

afterEach(async () => {
  view.unmount()
  dismissToast()
  await disposeAccountWorld(account)
})

/** Fills the inputs in screen order and submits the form. */
async function submit(...values: string[]): Promise<void> {
  const inputs = view.findAll('input.text-input')
  for (const [index, value] of values.entries()) await inputs[index]?.setValue(value)
  await view.get('form').trigger('submit')
  await flushPromises()
}

function button(label: string): ReturnType<VueWrapper['get']> {
  const found = view.findAll('button').find((b) => b.text() === label)
  if (!found) throw new Error(`no button ${label}`)
  return found
}

async function signUpLan(): Promise<void> {
  await account.auth.signUp({ email: 'lan@example.com', password: PASSWORD, displayName: 'Lan' })
}

function heading(): string {
  return view.get('main h1').text()
}

describe('sign in', () => {
  it('shows the wrong-password state', async () => {
    await open('/login')
    await submit('minh@example.com', 'not-the-password')
    expect(view.text()).toContain('Email hoặc mật khẩu chưa đúng')
    expect(view.findAll('input.is-error')).toHaveLength(2)
    expect(router.currentRoute.value.path).toBe('/login')
  })

  it('asks for both fields before calling the server', async () => {
    await open('/login')
    await submit('', '')
    expect(view.text()).toContain('Nhập email và mật khẩu')
    expect(account.remote.callsOf('signIn')).toHaveLength(0)
  })

  it('goes to the month screen when the account has a household', async () => {
    await open('/login')
    await createOwner(account.world)
    await submit('minh@example.com', PASSWORD)
    await waitFor(() => expect(router.currentRoute.value.path).toBe('/'))
    await waitFor(() => expect(view.find('.sync-status').exists()).toBe(true))
    expect(view.findAll('.home-head__who .author')).toHaveLength(1)
  })
})

describe('create account', () => {
  it('validates the fields', async () => {
    await open('/signup')
    await submit('', 'nope', 'short')
    expect(view.text()).toContain('Nhập tên của bạn')
    expect(view.text()).toContain('Nhập email hợp lệ')
    expect(view.text()).toContain('Mật khẩu ít nhất 8 ký tự')
    expect(account.remote.callsOf('signUp')).toHaveLength(0)
  })

  it('asks to confirm the e-mail when the project requires it', async () => {
    await open('/signup', { server: { isConfirmationRequired: true } })
    await submit('Lan', 'lan@example.com', PASSWORD)
    expect(view.text()).toContain('Kiểm tra email của bạn')
    expect(view.text()).toContain('lan@example.com')
  })

  it('leads to the household, then to an invite link that can be copied', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    await open('/signup')
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    await submit('Lan', 'lan@example.com', PASSWORD)
    await waitFor(() => expect(heading()).toBe('Sổ của gia đình'))
    await submit('Nhà Lan')
    await waitFor(() => expect(router.currentRoute.value.path).toBe('/settings/household'))
    await waitFor(() => expect(view.text()).toContain('Nhà Lan'))
    await button('Tạo link mời').trigger('click')
    await flushPromises()
    const link = view.get('.invite__link').text()
    expect(link).toMatch(/\/invite#from=[^/]+\/[0-9a-f]{20}$/)
    await button('Sao chép link').trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith(link)
    expect(view.text()).toContain('Đã sao chép link mời')
  })
})

describe('invite', () => {
  it('creates the account, joins, and the household is then full', async () => {
    await open('/')
    const { code } = await createOwner(account.world)
    view.unmount()
    await visit(`/invite#${code}`)
    await submit('Lan', 'lan@example.com', PASSWORD)
    await waitFor(() => expect(router.currentRoute.value.path).toBe('/'))
    expect(localStorage.getItem('sonha.invite.pending')).toBeNull()
    await router.push('/settings/household')
    await waitFor(() => expect(view.text()).toContain('Sổ đã đủ hai người'))
    expect(view.findAll('.row-static')).toHaveLength(2)
    expect(view.text()).toContain('Lan (bạn)')
    expect(view.find('.invite').exists()).toBe(false)
  })

  it('shows the expired state', async () => {
    await open('/')
    const { code } = await createOwner(account.world)
    account.world.clock.advance(8 * 24 * 60 * 60 * 1000)
    await signUpLan()
    view.unmount()
    await visit(`/invite#${code}`)
    await submit()
    expect(heading()).toBe('Link đã hết hạn')
    expect(localStorage.getItem('sonha.invite.pending')).toBeNull()
  })

  it('shows the used state', async () => {
    // Three accounts on one test device: never bind it.
    await open('/', { binding: { read: () => null, write: () => {} } })
    const { code } = await createOwner(account.world)
    await signUpLan()
    await account.auth.acceptInvite(code)
    await account.auth.signOut()
    await account.auth.signUp({ email: 'x@example.com', password: PASSWORD, displayName: 'X' })
    view.unmount()
    await visit(`/invite#${code}`)
    await submit()
    expect(heading()).toBe('Link đã được dùng')
  })

  it('does not spend the invite when this device belongs to another account', async () => {
    await open('/', {
      binding: { read: () => ({ userId: 'x', householdId: 'y', isDone: true }), write: () => {} },
    })
    const { code } = await createOwner(account.world)
    view.unmount()
    await visit(`/invite#${code}`)
    await submit('Lan', 'lan@example.com', PASSWORD)
    expect(account.remote.callsOf('acceptInvite')).toHaveLength(0)
    expect(view.text()).toContain('tài khoản khác')
    await button('Đăng xuất').trigger('click')
    await waitFor(() => expect(account.auth.user).toBeNull())
  })

  it('can be joined by pasting the link on the setup screen', async () => {
    await open('/')
    const { code } = await createOwner(account.world)
    await signUpLan()
    view.unmount()
    await visit('/household/setup')
    await view.findAll('.seg__btn')[1]?.trigger('click')
    await submit(`https://so.example/invite#${code}`)
    await waitFor(() => expect(router.currentRoute.value.path).toBe('/'))
    expect(account.auth.household?.members).toHaveLength(2)
  })
})

describe('Cài đặt account', () => {
  it('invites to sign in when signed out', async () => {
    await open('/settings')
    expect(view.get('a.cell[href="/login"]').text()).toContain('Đăng nhập để đồng bộ')
    expect(view.text()).not.toContain('Đăng xuất')
  })

  it('shows the household card and signs out after a confirm', async () => {
    await open('/settings')
    await signUpLan()
    await account.auth.createHousehold('Nhà Lan')
    await flushPromises()
    expect(view.get('.household-card').text()).toContain('Chờ vợ/chồng tham gia')
    await button('Đăng xuất').trigger('click')
    await flushPromises()
    expect(account.auth.status).toBe('ready')
    view.getComponent(ConfirmDialog).vm.$emit('confirm')
    await waitFor(() => expect(account.auth.status).toBe('signed-out'))
    await waitFor(() => expect(view.text()).toContain('Đăng nhập để đồng bộ'))
  })
})

describe('sync status on Tháng', () => {
  it('is absent without an account', async () => {
    await open('/')
    expect(view.find('.sync-status').exists()).toBe(false)
    expect(view.find('.sync-banner').exists()).toBe(false)
  })

  it('shows the offline banner and the pending badge', async () => {
    await open('/')
    await signUpLan()
    await account.auth.createHousehold('Nhà Lan')
    await waitFor(() => expect(view.find('.sync-status--synced').exists()).toBe(true))
    account.remote.isOffline = true
    account.env.setOnline(false)
    await account.ledger.addTransaction({
      kind: 'expense',
      amountVnd: 45_000,
      categoryId: account.ledger.expenseCategories[0]?.id ?? '',
      occurredOn: '2026-12-09',
      note: '',
    })
    await waitFor(() => expect(view.find('.sync-status__badge').text()).toBe('1'))
    expect(view.get('.sync-banner--offline').text()).toContain('Đang offline')
    expect(view.get('.sync-status').text()).toContain('Offline, 1 khoản chờ gửi')
  })

  it('offers a retry when the household could not be loaded', async () => {
    await open('/', {
      before: async (_world, remote) => {
        await remote.signUp({ email: 'lan@example.com', password: PASSWORD, displayName: 'Lan' })
        await remote.createHousehold('Nhà Lan')
        const { RemoteError } = await import('@/data/remote/types')
        remote.failNext('loadHousehold', new RemoteError('retryable', 'server_error'))
      },
    })
    expect(view.get('.sync-banner--error').text()).toContain('Máy chủ đang gặp trục trặc')
    await button('Thử lại').trigger('click')
    await waitFor(() => expect(view.find('.sync-banner').exists()).toBe(false))
    expect(account.auth.status).toBe('ready')
  })
})
