import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeGoal } from '../test/ledgerFixtures'
import { IndexedDbRepository } from './indexedDbRepository'
import { wipeDevice } from './wipeDevice'

const DB = 'wipe-test'

afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
})

describe('wipeDevice', () => {
  it('ends the session, deletes the database and storage, then reloads', async () => {
    const repo = await IndexedDbRepository.open({ dbName: DB })
    await repo.setCursor('transactions', '2026-12-01T00:00:00.000Z')
    await repo.createSavingsGoal(makeGoal())
    localStorage.setItem('sonha.prefs', '{}')
    localStorage.setItem('sb-x-auth-token', 'token')
    const order: string[] = []

    await wipeDevice({
      dbName: DB,
      endSession: async () => {
        order.push('session')
      },
      reload: () => order.push(`reload:${localStorage.length}`),
    })

    expect(order).toEqual(['session', 'reload:0'])
    const fresh = await IndexedDbRepository.open({ dbName: DB })
    expect(await fresh.getCursor('transactions')).toBeNull()
    expect(await fresh.listSavingsGoals({ includeDeleted: true })).toEqual([])
    fresh.close()
    repo.close()
  })

  it('still wipes when signing out fails', async () => {
    const reload = vi.fn()
    await wipeDevice({ dbName: DB, endSession: () => Promise.reject(new Error('offline')), reload })
    expect(reload).toHaveBeenCalledOnce()
  })

  it('keeps local storage and does not reload when the database cannot be deleted', async () => {
    // A connection that ignores `versionchange`, like a tab that never lets go.
    const holder = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('held', 1)
      request.onsuccess = () => resolve(request.result)
    })
    localStorage.setItem('sonha.prefs', '{}')
    const reload = vi.fn()
    vi.useFakeTimers({ toFake: ['setTimeout'] })

    const wiping = wipeDevice({ dbName: 'held', endSession: () => Promise.resolve(), reload })
    const failure = expect(wiping).rejects.toThrow('database_blocked')
    await vi.advanceTimersByTimeAsync(5000)
    await failure

    expect(reload).not.toHaveBeenCalled()
    expect(localStorage.getItem('sonha.prefs')).toBe('{}')
    holder.close()
  })
})
