import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Missing Supabase env vars. Set NEXT_PUBLIC_SUPABASE_URL and ' +
      'NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local (see .env.local.example).',
  )
}

/**
 * Shared Supabase client.
 *
 * Party Split has no auth — sessions are identified by their id/link — so we
 * disable session persistence and use the anon key directly from the browser.
 */
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
})

// --- Row types (mirror supabase/schema.sql) -------------------------------

export type Session = {
  id: string
  name: string
  base_currency: string
  created_at: string
}

export type Participant = {
  id: string
  session_id: string
  name: string
  created_at: string
}

export type Expense = {
  id: string
  session_id: string
  /** Participant who fronted the money. */
  payer_id: string
  description: string | null
  /** Amount in `currency`. */
  amount: number
  /** ISO 4217 code, e.g. "USD", "EUR". */
  currency: string
  /** Multiplier to convert `amount` into the session's base_currency. */
  exchange_rate: number
  /** Participants this expense is split evenly across. */
  participant_ids: string[]
  created_at: string
}
