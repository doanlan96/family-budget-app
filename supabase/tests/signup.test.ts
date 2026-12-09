import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb, isolated, optionalSql, rejects, signUp, USER_A, USER_B, USER_C } from './harness'

let db: PGlite
beforeAll(async () => {
  db = await createDb()
})
afterAll(async () => {
  await db.close()
})

describe('base migrations do not limit signups', () => {
  it('three accounts can be created without the optional file', () =>
    isolated(db, async (c) => {
      await signUp(c, USER_A, 'a@example.com')
      await signUp(c, USER_B, 'b@example.com')
      await signUp(c, USER_C, 'c@example.com')
      expect(await c.admin('select count(*)::int as n from public.profiles')).toEqual([{ n: 3 }])
    }))
})

describe('optional hardening: limit_signups', () => {
  it('allows 2 accounts and rejects the 3rd; raising the limit unblocks it', () =>
    isolated(db, async (c) => {
      await c.script(optionalSql('20261209000900_limit_signups.sql'))
      expect(await c.admin('select max_users from public.signup_limit')).toEqual([{ max_users: 2 }])
      await signUp(c, USER_A, 'a@example.com')
      await signUp(c, USER_B, 'b@example.com')
      await rejects(signUp(c, USER_C, 'c@example.com'), /signup_limit_reached/)
      expect(await c.admin('select count(*)::int as n from auth.users')).toEqual([{ n: 2 }])
      // owner raises N (SQL editor)
      await c.admin('update public.signup_limit set max_users = 3')
      await signUp(c, USER_C, 'c@example.com')
      expect(await c.admin('select count(*)::int as n from auth.users')).toEqual([{ n: 3 }])
    }))

  it('lock-out risk: a stray signup takes a slot until it is deleted', () =>
    isolated(db, async (c) => {
      await c.script(optionalSql('20261209000900_limit_signups.sql'))
      await signUp(c, USER_A, 'a@example.com')
      await signUp(c, USER_C, 'typo@example.com') // mistaken signup
      await rejects(signUp(c, USER_B, 'spouse@example.com'), /signup_limit_reached/)
      await c.admin('delete from auth.users where id = $1', [USER_C])
      await signUp(c, USER_B, 'spouse@example.com')
    }))

  it('the config table is unreachable from the API roles', () =>
    isolated(db, async (c) => {
      await c.script(optionalSql('20261209000900_limit_signups.sql'))
      await rejects(
        c.asAnon((q) => q('select * from public.signup_limit')),
        /permission denied/,
      )
      await signUp(c, USER_A, 'a@example.com')
      await rejects(
        c.asUser(USER_A, (q) => q('select * from public.signup_limit')),
        /permission denied/,
      )
      await rejects(
        c.asUser(USER_A, (q) => q('update public.signup_limit set max_users = 99')),
        /permission denied/,
      )
      await rejects(
        c.asUser(USER_A, (q) => q('select public.enforce_signup_limit()')),
        /permission denied/,
      )
      const rls = await c.admin(
        "select relrowsecurity from pg_class where oid = 'public.signup_limit'::regclass",
      )
      expect(rls).toEqual([{ relrowsecurity: true }])
    }))
})
