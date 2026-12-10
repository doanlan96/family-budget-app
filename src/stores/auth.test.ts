import { afterEach, describe, expect, it } from 'vitest'
import {
  type AccountWorld,
  type AccountWorldOptions,
  createAccountWorld,
  createOwner,
  disposeAccountWorld,
  PASSWORD,
  waitFor,
} from '@/components/account/accountTestKit'
import { authorInfo } from '@/components/ledger/author'
import { createMemoryBinding } from '@/data/sync/onboarding'

let account: AccountWorld

async function start(options: AccountWorldOptions = {}): Promise<AccountWorld> {
  account = await createAccountWorld(options)
  return account
}

afterEach(async () => {
  await disposeAccountWorld(account)
})

async function signUp(email = 'lan@example.com', displayName = 'Lan'): Promise<void> {
  await account.auth.signUp({ email, password: PASSWORD, displayName })
}

async function addSpend(): Promise<void> {
  const categoryId = account.ledger.expenseCategories[0]?.id ?? ''
  await account.ledger.addTransaction({
    kind: 'expense',
    amountVnd: 45_000,
    categoryId,
    occurredOn: '2026-12-09',
    note: '',
  })
}

describe('auth and sync stores', () => {
  it('stays local-only and usable when Supabase is not configured', async () => {
    await start({ isConfigured: false })
    expect(account.auth.status).toBe('unconfigured')
    expect(account.sync.status).toBe('disabled')
    await addSpend()
    expect(account.ledger.transactions).toHaveLength(1)
    await expect(account.auth.signIn('a@b.c', PASSWORD)).rejects.toMatchObject({ kind: 'fatal' })
  })

  it('restores to signed out, and a wrong password changes nothing', async () => {
    await start()
    expect(account.auth.status).toBe('signed-out')
    await expect(account.auth.signIn('no@example.com', 'wrong-pass')).rejects.toMatchObject({
      code: 'invalid_credentials',
    })
    expect(account.auth.status).toBe('signed-out')
    expect(account.auth.user).toBeNull()
  })

  it('restores a stored session straight into the household', async () => {
    await start({
      before: async (_world, remote) => {
        await remote.signUp({ email: 'lan@example.com', password: PASSWORD, displayName: 'Lan' })
        await remote.createHousehold('Nhà mình')
      },
    })
    expect(account.auth.status).toBe('ready')
    expect(account.auth.household?.name).toBe('Nhà mình')
  })

  it('creates a household and pushes what was entered while signed out', async () => {
    await start()
    await addSpend()
    await signUp()
    expect(account.auth.status).toBe('no-household')
    await account.auth.createHousehold('Nhà mình')
    expect(account.auth.status).toBe('ready')
    await waitFor(() => expect(account.sync.lastSyncedAt).not.toBeNull())
    const householdId = account.auth.household?.id ?? ''
    await waitFor(() =>
      expect(account.world.server.rows('transactions', householdId)).toHaveLength(1),
    )
    expect(account.sync.pending).toBe(0)
  })

  it('signs out on purpose without reporting an expired session, keeping the data', async () => {
    await start()
    await signUp()
    await account.auth.createHousehold('Nhà mình')
    await addSpend()
    await account.auth.signOut()
    // Another queued action runs after anything the sign-out left behind.
    await account.auth.refreshHousehold()
    await waitFor(() => expect(account.auth.status).toBe('signed-out'))
    expect(account.auth.error).toBeNull()
    expect(account.sync.status).toBe('disabled')
    expect(account.ledger.transactions).toHaveLength(1)
  })

  it('reports a session that ended elsewhere', async () => {
    await start()
    await signUp()
    await account.remote.signOut()
    await waitFor(() => expect(account.auth.status).toBe('signed-out'))
    expect(account.auth.error?.code).toBe('not_authenticated')
  })

  it('counts what is waiting while offline and sends it when the network is back', async () => {
    await start()
    await signUp()
    await account.auth.createHousehold('Nhà mình')
    await waitFor(() => expect(account.sync.lastSyncedAt).not.toBeNull())
    account.remote.isOffline = true
    account.env.setOnline(false)
    await addSpend()
    await waitFor(() => expect(account.sync.pending).toBe(1))
    expect(account.sync.status).toBe('offline')
    account.remote.isOffline = false
    account.env.setOnline(true)
    await account.sync.syncNow()
    await waitFor(() => expect(account.sync.pending).toBe(0))
  })

  it("never puts this device's data into another account's household", async () => {
    const binding = createMemoryBinding({ userId: 'someone', householdId: 'other', isDone: true })
    await start({ binding })
    await createOwner(account.world)
    await expect(account.auth.signIn('minh@example.com', PASSWORD)).rejects.toMatchObject({
      code: 'account_mismatch',
    })
    expect(account.auth.status).toBe('stuck')
    expect(account.auth.isForeignDevice).toBe(true)
    expect(account.sync.status).toBe('disabled')
  })

  it('names who entered a row from the household members, also after signing out', async () => {
    await start()
    const { phone, code } = await createOwner(account.world)
    await signUp()
    await account.auth.acceptInvite(code)
    const partner = phone.user?.id ?? ''
    const self = account.auth.user?.id ?? ''
    expect(authorInfo(partner)).toMatchObject({ name: 'minh@example.com', initial: 'M', tone: 2 })
    expect(authorInfo(self)).toMatchObject({ name: 'Bạn', initial: 'L', tone: 1 })
    await account.auth.signOut()
    expect(authorInfo(self).name).toBe('Bạn')
    expect(authorInfo(partner).name).toBe('minh@example.com')
  })
})
