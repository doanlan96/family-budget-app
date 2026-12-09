import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseClient } from './supabase'

describe('createSupabaseClient', () => {
  it.each([
    ['both missing', undefined, undefined],
    ['empty strings', '', ''],
    ['blank url', '   ', 'key'],
    ['missing key', 'https://abc.supabase.co', undefined],
    ['missing url', undefined, 'key'],
    ['not a url', 'abc', 'key'],
    ['wrong protocol', 'ftp://abc.supabase.co', 'key'],
  ])('returns null when not configured (%s)', (_name, url, key) => {
    expect(createSupabaseClient(url, key)).toBeNull()
  })

  it('creates a client when both values are valid', () => {
    expect(createSupabaseClient('https://abc.supabase.co', 'anon-key')).not.toBeNull()
  })
})

describe('supabase module', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('without env: null client, isSupabaseConfigured false, nothing logged', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '')
    const spies = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'log')]
    const mod = await import('./supabase')
    expect(mod.supabase).toBeNull()
    expect(mod.isSupabaseConfigured).toBe(false)
    for (const spy of spies) expect(spy).not.toHaveBeenCalled()
  })

  it('with env: a client and isSupabaseConfigured true', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://abc.supabase.co')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key')
    const mod = await import('./supabase')
    expect(mod.supabase).not.toBeNull()
    expect(mod.isSupabaseConfigured).toBe(true)
  })
})
