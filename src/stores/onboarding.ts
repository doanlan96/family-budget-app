/**
 * First-run introduction (DESIGN section 4, row 9). It shows only on a genuinely fresh install:
 * the app was opened at its start page, no invite or sign-in is in progress, the ledger has never
 * held a transaction and is not bound to an account. Finishing (or skipping) is remembered.
 */
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { readPendingInvite } from '@/components/account/invite'
import type { LedgerStorage } from '@/data/storage'
import { useLedgerStore } from './ledger'

export const ONBOARDING_KEY = 'sonha.onboarding'

const DONE = 'done'
/** Opening one of these first means the person is here for an account, not for an introduction. */
const ACCOUNT_PATHS = ['/invite', '/login', '/signup', '/household/setup']
/** Fragment or query keys of an e-mail confirmation / recovery redirect (Supabase). */
const AUTH_PARAMS = /[#?&](access_token|refresh_token|code|token_hash|error_description|type)=/
const ALL_TIME = { from: '0000-01-01', to: '9999-12-31' }

export type EntryLocation = Pick<Location, 'pathname' | 'search' | 'hash'>

/** `checking` = nothing is painted yet, so the home screen does not flash before the intro. */
export type OnboardingState = 'closed' | 'checking' | 'open'

export function isAccountEntry({ pathname, search, hash }: EntryLocation): boolean {
  const path = pathname.replace(/\/+$/, '') || '/'
  return ACCOUNT_PATHS.includes(path) || AUTH_PARAMS.test(search) || AUTH_PARAMS.test(hash)
}

function readFlag(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDING_KEY) === DONE
  } catch {
    return true // cannot remember anything: never nag
  }
}

/** False when the storage refused. */
function writeFlag(): boolean {
  try {
    window.localStorage.setItem(ONBOARDING_KEY, DONE)
    return true
  } catch {
    return false
  }
}

async function isUnused(repository: LedgerStorage): Promise<boolean> {
  const [rows, binding] = await Promise.all([
    repository.listTransactions(ALL_TIME, { includeDeleted: true }),
    repository.getBinding(),
  ])
  return rows.length === 0 && !binding
}

export const useOnboardingStore = defineStore('onboarding', () => {
  const state = ref<OnboardingState>('closed')
  /** The introduction just ended: show the install hint once. */
  const isInstallHintDue = ref(false)

  const isOpen = computed(() => state.value === 'open')
  const isChecking = computed(() => state.value === 'checking')

  /** Call once at startup with the address the app was opened at. */
  async function start(entry: EntryLocation): Promise<void> {
    if (state.value !== 'closed' || readFlag()) return
    if (isAccountEntry(entry) || readPendingInvite()) {
      writeFlag()
      return
    }
    // Any other deep link keeps its screen; the introduction can wait for a normal opening.
    if (entry.pathname !== '/') return

    state.value = 'checking'
    try {
      const ledger = useLedgerStore()
      await ledger.init()
      if (await isUnused(ledger.getRepository())) {
        state.value = 'open'
        return
      }
      writeFlag() // an existing book: emptying it later must not bring the intro back
    } catch {
      // the ledger failed to open: the home screen explains that, not the introduction
    }
    state.value = 'closed'
  }

  /** "Bắt đầu" and "Bỏ qua" end the same way. */
  function finish(): void {
    writeFlag()
    state.value = 'closed'
    isInstallHintDue.value = true
  }

  function clearInstallHint(): void {
    isInstallHintDue.value = false
  }

  return { state, isOpen, isChecking, isInstallHintDue, start, finish, clearInstallHint }
})
