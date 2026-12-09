import { createClient, type SupabaseClient } from '@supabase/supabase-js'

function isHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value)
    return protocol === 'https:' || protocol === 'http:'
  } catch {
    return false
  }
}

/**
 * Returns null when the URL or anon key is missing or malformed, so the app still runs
 * (offline-only / before Supabase is set up). Never logs the values.
 */
export function createSupabaseClient(url?: string, anonKey?: string): SupabaseClient | null {
  const cleanUrl = url?.trim() ?? ''
  const cleanKey = anonKey?.trim() ?? ''
  if (!cleanUrl || !cleanKey || !isHttpUrl(cleanUrl)) return null
  return createClient(cleanUrl, cleanKey)
}

export const supabase: SupabaseClient | null = createSupabaseClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
)

export const isSupabaseConfigured: boolean = supabase !== null
