/**
 * Hand-written types for the Supabase schema (supabase/migrations). Keep in sync by hand:
 * there is no generator. Timestamps and dates travel as ISO strings; `date` columns are
 * 'YYYY-MM-DD'. bigint columns (amount_vnd, limit_vnd) are numbers: PostgREST sends JSON
 * numbers, which are exact up to 2^53 (about 9 000 000 000 000 000 dong).
 */

export type Uuid = string
export type IsoTimestamp = string
export type IsoDate = string

export type TransactionKind = 'expense' | 'income'
export type RecurringFrequency = 'weekly' | 'monthly' | 'yearly'

/** Per-person synced theme (profiles.theme). Free-form keys are tolerated. */
export interface ThemeSettings {
  preset?: string
  scheme?: 'auto' | 'light' | 'dark'
  customAccent?: string
  [key: string]: string | number | boolean | null | undefined
}

// ---------------------------------------------------------------------------
// Rows (what select returns)
// ---------------------------------------------------------------------------
export interface ProfileRow {
  id: Uuid
  display_name: string
  theme: ThemeSettings
  created_at: IsoTimestamp
}

export interface HouseholdRow {
  id: Uuid
  name: string
  created_by: Uuid
  created_at: IsoTimestamp
}

export interface HouseholdMemberRow {
  household_id: Uuid
  user_id: Uuid
  joined_at: IsoTimestamp
}

/** The API never exposes code_hash. */
export interface InviteRow {
  id: Uuid
  household_id: Uuid
  created_by: Uuid
  created_at: IsoTimestamp
  expires_at: IsoTimestamp
  used_by: Uuid | null
  used_at: IsoTimestamp | null
}

export interface CategoryRow {
  id: Uuid
  household_id: Uuid
  kind: TransactionKind
  name: string
  icon: string
  /** colour slot 1..10 (design token --cat-N) */
  color: number
  sort_order: number
  hidden: boolean
  created_at: IsoTimestamp
  updated_at: IsoTimestamp
  edited_at: IsoTimestamp
  deleted_at: IsoTimestamp | null
}

export interface TransactionRow {
  id: Uuid
  household_id: Uuid
  kind: TransactionKind
  amount_vnd: number
  category_id: Uuid
  occurred_on: IsoDate
  note: string
  created_by: Uuid
  created_at: IsoTimestamp
  updated_at: IsoTimestamp
  edited_at: IsoTimestamp
  deleted_at: IsoTimestamp | null
  recurring_rule_id: Uuid | null
  recurring_date: IsoDate | null
}

export interface BudgetRow {
  id: Uuid
  household_id: Uuid
  /** null = the whole-household total limit */
  category_id: Uuid | null
  limit_vnd: number
  created_at: IsoTimestamp
  updated_at: IsoTimestamp
  edited_at: IsoTimestamp
  deleted_at: IsoTimestamp | null
}

export interface RecurringRuleRow {
  id: Uuid
  household_id: Uuid
  kind: TransactionKind
  amount_vnd: number
  category_id: Uuid
  note: string
  frequency: RecurringFrequency
  start_on: IsoDate
  end_on: IsoDate | null
  generate_from: IsoDate | null
  active: boolean
  created_by: Uuid
  created_at: IsoTimestamp
  updated_at: IsoTimestamp
  edited_at: IsoTimestamp
  deleted_at: IsoTimestamp | null
}

export type SavingsEntryKind = 'opening' | 'move'

export interface SavingsGoalRow {
  id: Uuid
  household_id: Uuid
  name: string
  icon: string
  /** colour slot 1..10 (design token --cat-N) */
  color: number
  target_vnd: number
  target_date: IsoDate | null
  created_at: IsoTimestamp
  updated_at: IsoTimestamp
  edited_at: IsoTimestamp
  deleted_at: IsoTimestamp | null
}

export interface SavingsEntryRow {
  id: Uuid
  household_id: Uuid
  kind: SavingsEntryKind
  /** null for 'opening', set for 'move' */
  goal_id: Uuid | null
  /** 'opening': >= 0; 'move': never 0, negative is a withdrawal */
  amount_vnd: number
  occurred_on: IsoDate
  note: string
  created_by: Uuid
  created_at: IsoTimestamp
  updated_at: IsoTimestamp
  edited_at: IsoTimestamp
  deleted_at: IsoTimestamp | null
}

// ---------------------------------------------------------------------------
// Insert / Update shapes. updated_at is always set by the server; household_id and
// created_by cannot change after insert (the server rejects it).
// ---------------------------------------------------------------------------
export type CategoryInsert = Pick<
  CategoryRow,
  'household_id' | 'kind' | 'name' | 'icon' | 'color'
> &
  Partial<
    Pick<CategoryRow, 'id' | 'sort_order' | 'hidden' | 'created_at' | 'edited_at' | 'deleted_at'>
  >
export type CategoryUpdate = Partial<
  Pick<
    CategoryRow,
    'name' | 'icon' | 'color' | 'sort_order' | 'hidden' | 'edited_at' | 'deleted_at'
  >
>

export type TransactionInsert = Pick<
  TransactionRow,
  'id' | 'household_id' | 'kind' | 'amount_vnd' | 'category_id' | 'occurred_on' | 'created_by'
> &
  Partial<
    Pick<
      TransactionRow,
      'note' | 'created_at' | 'edited_at' | 'deleted_at' | 'recurring_rule_id' | 'recurring_date'
    >
  >
export type TransactionUpdate = Partial<
  Pick<
    TransactionRow,
    'kind' | 'amount_vnd' | 'category_id' | 'occurred_on' | 'note' | 'edited_at' | 'deleted_at'
  >
>

export type BudgetInsert = Pick<BudgetRow, 'household_id' | 'limit_vnd'> &
  Partial<Pick<BudgetRow, 'id' | 'category_id' | 'created_at' | 'edited_at' | 'deleted_at'>>
export type BudgetUpdate = Partial<Pick<BudgetRow, 'limit_vnd' | 'edited_at' | 'deleted_at'>>

export type RecurringRuleInsert = Pick<
  RecurringRuleRow,
  | 'id'
  | 'household_id'
  | 'kind'
  | 'amount_vnd'
  | 'category_id'
  | 'frequency'
  | 'start_on'
  | 'created_by'
> &
  Partial<
    Pick<
      RecurringRuleRow,
      'note' | 'end_on' | 'generate_from' | 'active' | 'created_at' | 'edited_at' | 'deleted_at'
    >
  >
export type RecurringRuleUpdate = Partial<
  Pick<
    RecurringRuleRow,
    | 'kind'
    | 'amount_vnd'
    | 'category_id'
    | 'note'
    | 'frequency'
    | 'start_on'
    | 'end_on'
    | 'generate_from'
    | 'active'
    | 'edited_at'
    | 'deleted_at'
  >
>

export type SavingsGoalInsert = Pick<
  SavingsGoalRow,
  'id' | 'household_id' | 'name' | 'icon' | 'color' | 'target_vnd'
> &
  Partial<Pick<SavingsGoalRow, 'target_date' | 'created_at' | 'edited_at' | 'deleted_at'>>
export type SavingsGoalUpdate = Partial<
  Pick<
    SavingsGoalRow,
    'name' | 'icon' | 'color' | 'target_vnd' | 'target_date' | 'edited_at' | 'deleted_at'
  >
>

export type SavingsEntryInsert = Pick<
  SavingsEntryRow,
  'id' | 'household_id' | 'kind' | 'amount_vnd' | 'occurred_on' | 'created_by'
> &
  Partial<Pick<SavingsEntryRow, 'goal_id' | 'note' | 'created_at' | 'edited_at' | 'deleted_at'>>
export type SavingsEntryUpdate = Partial<
  Pick<SavingsEntryRow, 'amount_vnd' | 'occurred_on' | 'note' | 'edited_at' | 'deleted_at'>
>

/** Only these two columns are updatable, and only on your own profile. */
export type ProfileUpdate = Partial<Pick<ProfileRow, 'display_name' | 'theme'>>

// ---------------------------------------------------------------------------
// RPC
// ---------------------------------------------------------------------------
/** Error codes raised as the Postgres error message by the RPCs. */
export type RpcErrorCode =
  | 'not_authenticated'
  | 'already_in_household'
  | 'not_in_household'
  | 'invalid_name'
  | 'invalid_invite'
  | 'invite_used'
  | 'invite_expired'
  | 'household_full'

export interface CreateInviteResult {
  /** plaintext; shown once, never retrievable again */
  code: string
  expires_at: IsoTimestamp
}

export interface Functions {
  create_household: { Args: { p_name: string }; Returns: HouseholdRow }
  /** PostgREST returns a one-element array for a set-returning function */
  create_invite: { Args: Record<string, never>; Returns: CreateInviteResult[] }
  /** returns the household id */
  accept_invite: { Args: { p_code: string }; Returns: Uuid }
}

export interface Tables {
  profiles: { Row: ProfileRow; Insert: never; Update: ProfileUpdate }
  households: { Row: HouseholdRow; Insert: never; Update: never }
  household_members: { Row: HouseholdMemberRow; Insert: never; Update: never }
  invites: { Row: InviteRow; Insert: never; Update: never }
  categories: {
    Row: CategoryRow
    Insert: CategoryInsert
    Update: CategoryUpdate
  }
  transactions: {
    Row: TransactionRow
    Insert: TransactionInsert
    Update: TransactionUpdate
  }
  budgets: { Row: BudgetRow; Insert: BudgetInsert; Update: BudgetUpdate }
  recurring_rules: {
    Row: RecurringRuleRow
    Insert: RecurringRuleInsert
    Update: RecurringRuleUpdate
  }
  savings_goals: {
    Row: SavingsGoalRow
    Insert: SavingsGoalInsert
    Update: SavingsGoalUpdate
  }
  savings_entries: {
    Row: SavingsEntryRow
    Insert: SavingsEntryInsert
    Update: SavingsEntryUpdate
  }
}

/** Shape compatible with `createClient<Database>()` from @supabase/supabase-js. */
export interface Database {
  public: {
    Tables: Tables
    Views: Record<string, never>
    Functions: Functions
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}
