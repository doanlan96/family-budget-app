import { readFileSync } from 'node:fs'
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Ctx, createDb, isolated, rejects, signUp, USER_A, USER_B, USER_C } from './harness'

let db: PGlite
beforeAll(async () => {
  db = await createDb()
})
afterAll(async () => {
  await db.close()
})

const createHousehold = (c: Ctx, uid: string, name = 'Nhà') =>
  c.asUser(uid, async (q) =>
    String((await q('select id from public.create_household($1)', [name]))[0].id),
  )
const createInvite = (c: Ctx, uid: string) =>
  c.asUser(uid, async (q) => (await q('select code, expires_at from public.create_invite()'))[0])
const accept = (c: Ctx, uid: string, code: string) =>
  c.asUser(uid, async (q) => String((await q('select public.accept_invite($1) as h', [code]))[0].h))

describe('create_household', () => {
  it('creates household + membership + the default categories from the prototype', () =>
    isolated(db, async (c) => {
      await signUp(c, USER_A, 'a@example.com')
      const hh = await createHousehold(c, USER_A, '  Nhà của Minh ')
      expect(
        await c.admin('select name, created_by from public.households where id = $1', [hh]),
      ).toEqual([{ name: 'Nhà của Minh', created_by: USER_A }])
      expect(
        await c.admin('select user_id from public.household_members where household_id = $1', [hh]),
      ).toEqual([{ user_id: USER_A }])

      // expected values come straight from design/prototype/js/data.js
      const src = readFileSync(
        new URL('../../design/prototype/js/data.js', import.meta.url),
        'utf8',
      )
      const win: {
        FBData?: {
          categories: {
            type: string
            name: string
            icon: string
            c: number
            hidden: boolean
          }[]
        }
      } = {}
      new Function('window', src)(win)
      const proto = win.FBData?.categories ?? []
      const order: Record<string, number> = { expense: 0, income: 0 }
      const expected = proto.map((p) => ({
        kind: p.type,
        name: p.name,
        icon: p.icon,
        color: p.c,
        sort_order: ++order[p.type],
        hidden: p.hidden,
      }))
      expect(expected).toHaveLength(19)
      const actual = await c.admin(
        'select kind, name, icon, color::int as color, sort_order, hidden from public.categories where household_id = $1 order by kind desc, sort_order',
        [hh],
      )
      expect(actual).toEqual(
        [...expected].sort((x, y) =>
          x.kind === y.kind ? x.sort_order - y.sort_order : x.kind < y.kind ? 1 : -1,
        ),
      )
      expect(actual.filter((r) => r.hidden).map((r) => r.name)).toEqual(['Du lịch'])
      expect(actual.filter((r) => r.kind === 'expense' && !r.hidden)).toHaveLength(13)
      expect(actual.filter((r) => r.kind === 'income')).toHaveLength(5)
    }))

  it('refuses a second household, bad names and missing auth', () =>
    isolated(db, async (c) => {
      await signUp(c, USER_A, 'a@example.com')
      await createHousehold(c, USER_A)
      await rejects(createHousehold(c, USER_A, 'Another'), /already_in_household/)
      await signUp(c, USER_B, 'b@example.com')
      await rejects(createHousehold(c, USER_B, '   '), /invalid_name/)
      await rejects(createHousehold(c, USER_B, 'x'.repeat(61)), /invalid_name/)
      await rejects(
        c.asUserWithoutSub((q) => q("select * from public.create_household('x')")),
        /not_authenticated/,
      )
      expect(await c.admin('select count(*)::int as n from public.households')).toEqual([{ n: 1 }])
    }))
})

describe('invite flow', () => {
  it('create_invite returns a plaintext code once, stores only its hash, expires in 7 days', () =>
    isolated(db, async (c) => {
      await signUp(c, USER_A, 'a@example.com')
      await createHousehold(c, USER_A)
      const inv = await createInvite(c, USER_A)
      const code = String(inv.code)
      expect(code).toMatch(/^[0-9a-f]{20}$/)
      const [row] = await c.admin('select code_hash from public.invites')
      expect(row.code_hash).not.toContain(code)
      expect(row.code_hash).toMatch(/^[0-9a-f]{64}$/)
      const [{ ok }] = await c.admin(
        "select (expires_at = now() + interval '7 days') as ok from public.invites",
      )
      expect(ok).toBe(true)
    }))

  it('a non-member cannot create an invite', () =>
    isolated(db, async (c) => {
      await signUp(c, USER_A, 'a@example.com')
      await rejects(createInvite(c, USER_A), /not_in_household/)
    }))

  it('accept ok: the spouse joins, the invite is consumed', () =>
    isolated(db, async (c) => {
      await signUp(c, USER_A, 'a@example.com')
      await signUp(c, USER_B, 'b@example.com')
      const hh = await createHousehold(c, USER_A)
      const { code } = await createInvite(c, USER_A)
      // case and surrounding spaces are forgiven (people paste links)
      expect(await accept(c, USER_B, `  ${String(code).toUpperCase()} `)).toBe(hh)
      expect(
        (
          await c.admin(
            'select user_id from public.household_members where household_id = $1 order by user_id',
            [hh],
          )
        ).map((r) => r.user_id),
      ).toEqual([USER_A, USER_B])
      expect(await c.admin('select used_by from public.invites')).toEqual([{ used_by: USER_B }])
      // B now sees the shared categories
      expect(
        await c.asUser(USER_B, (q) => q('select count(*)::int as n from public.categories')),
      ).toEqual([{ n: 19 }])
    }))

  it('wrong code is rejected', () =>
    isolated(db, async (c) => {
      await signUp(c, USER_A, 'a@example.com')
      await signUp(c, USER_B, 'b@example.com')
      await createHousehold(c, USER_A)
      await createInvite(c, USER_A)
      await rejects(accept(c, USER_B, 'deadbeefdeadbeefdead'), /invalid_invite/)
      await rejects(accept(c, USER_B, ''), /invalid_invite/)
      await rejects(
        c.asUser(USER_B, (q) => q('select public.accept_invite(null)')),
        /invalid_invite/,
      )
    }))

  it('expired code is rejected', () =>
    isolated(db, async (c) => {
      await signUp(c, USER_A, 'a@example.com')
      await signUp(c, USER_B, 'b@example.com')
      await createHousehold(c, USER_A)
      const { code } = await createInvite(c, USER_A)
      await c.admin("update public.invites set expires_at = now() - interval '1 second'")
      await rejects(accept(c, USER_B, String(code)), /invite_expired/)
      expect(await c.admin('select 1 from public.household_members')).toHaveLength(1)
    }))

  it('a code is single use', () =>
    isolated(db, async (c) => {
      await signUp(c, USER_A, 'a@example.com')
      await signUp(c, USER_B, 'b@example.com')
      await signUp(c, USER_C, 'c@example.com')
      await createHousehold(c, USER_A)
      const { code } = await createInvite(c, USER_A)
      await accept(c, USER_B, String(code))
      await rejects(accept(c, USER_C, String(code)), /invite_used/)
    }))

  it('a third member is rejected (RPC and trigger)', () =>
    isolated(db, async (c) => {
      await signUp(c, USER_A, 'a@example.com')
      await signUp(c, USER_B, 'b@example.com')
      await signUp(c, USER_C, 'c@example.com')
      const hh = await createHousehold(c, USER_A)
      const { code } = await createInvite(c, USER_A)
      // the household fills up by another route after the invite was issued
      await c.admin(
        'insert into public.household_members (household_id, user_id) values ($1, $2)',
        [hh, USER_B],
      )
      // RPC path (hint rpc_check), not the trigger
      await rejects(accept(c, USER_C, String(code)), /household_full/, 'rpc_check')
      // a full household cannot mint new invites either
      await rejects(createInvite(c, USER_A), /household_full/, 'rpc_check')
      // the constraint does not depend on the RPC: a direct insert is refused too
      await rejects(
        c.admin('insert into public.household_members (household_id, user_id) values ($1, $2)', [
          hh,
          USER_C,
        ]),
        /household_full/,
        'member_limit_trigger',
      )
      expect(await c.admin('select 1 from public.household_members')).toHaveLength(2)
    }))

  it('a user already in a household cannot accept another invite; and is in at most one household', () =>
    isolated(db, async (c) => {
      await signUp(c, USER_A, 'a@example.com')
      await signUp(c, USER_B, 'b@example.com')
      await signUp(c, USER_C, 'c@example.com')
      const hhA = await createHousehold(c, USER_A, 'A')
      await createHousehold(c, USER_B, 'B')
      const { code } = await createInvite(c, USER_A)
      await rejects(accept(c, USER_B, String(code)), /already_in_household/)
      // invite is still usable by someone free
      expect(await accept(c, USER_C, String(code))).toBe(hhA)
      // the unique (user_id) constraint is the backstop under the RPC
      const hhB = String((await c.admin("select id from public.households where name = 'B'"))[0].id)
      await rejects(
        c.admin('insert into public.household_members (household_id, user_id) values ($1, $2)', [
          hhB,
          USER_C,
        ]),
        /unique|duplicate/,
      )
    }))

  it('a new invite revokes the previous unused one', () =>
    isolated(db, async (c) => {
      await signUp(c, USER_A, 'a@example.com')
      await signUp(c, USER_B, 'b@example.com')
      await createHousehold(c, USER_A)
      const first = await createInvite(c, USER_A)
      const second = await createInvite(c, USER_A)
      expect(first.code).not.toBe(second.code)
      expect(await c.admin('select 1 from public.invites')).toHaveLength(1)
      await rejects(accept(c, USER_B, String(first.code)), /invalid_invite/)
      await accept(c, USER_B, String(second.code))
    }))

  it('a user without a JWT subject cannot accept', () =>
    isolated(db, async (c) => {
      await rejects(
        c.asUserWithoutSub((q) => q("select public.accept_invite('x')")),
        /not_authenticated/,
      )
    }))
})
