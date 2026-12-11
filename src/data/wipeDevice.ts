/**
 * "Xoá toàn bộ dữ liệu": makes THIS DEVICE fresh again. It ends the session, deletes the local
 * database and empties local storage. It never deletes or changes ledger data on the server.
 */
import { deleteDB } from 'idb'
import { DB_NAME } from './indexedDbRepository'

const END_SESSION_TIMEOUT_MS = 5000
const DELETE_TIMEOUT_MS = 5000
const WIPE_CHANNEL = 'so-nha-wiped'

function announceWipe(): void {
  if (typeof BroadcastChannel === 'undefined') return
  const channel = new BroadcastChannel(WIPE_CHANNEL)
  channel.postMessage('wiped')
  channel.close()
}

/** Calls `listener` when the data on this device was wiped. Returns the unsubscribe. */
export function onDeviceWiped(listener: () => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {}
  const channel = new BroadcastChannel(WIPE_CHANNEL)
  channel.onmessage = () => listener()
  return () => channel.close()
}

export interface WipeDeviceOptions {
  /** Stops sync and signs out. A failure or a hang never blocks the wipe. */
  endSession: () => Promise<void>
  /** Called last, only after the data is gone. */
  reload: () => void
  dbName?: string
}

function wait(ms: number): Promise<'timeout'> {
  return new Promise((resolve) => setTimeout(() => resolve('timeout'), ms))
}

/** Open connections close themselves on `versionchange`; rejects if one still holds on. */
async function deleteLedgerDatabase(dbName: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const outcome = await Promise.race([deleteDB(dbName), wait(DELETE_TIMEOUT_MS)])
  if (outcome === 'timeout') throw new Error('database_blocked')
}

export async function wipeDevice(options: WipeDeviceOptions): Promise<void> {
  const { endSession, reload, dbName = DB_NAME } = options
  await Promise.race([endSession().catch(() => undefined), wait(END_SESSION_TIMEOUT_MS)])
  await deleteLedgerDatabase(dbName)
  // After the database: if that failed, nothing else is thrown away. This also drops any session
  // an offline sign-out could not remove.
  window.localStorage.clear()
  window.sessionStorage.clear()
  announceWipe()
  reload()
}
