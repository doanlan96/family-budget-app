import { describe, expect, it } from 'vitest'
import { inviteLink, parseInviteCode, parseInviterName } from '@/components/account/invite'
import { MemoryRepository } from '../memoryRepository'

describe('an edit is always newer than the row it edits', () => {
  it('even when the phone clock is behind the server stamp', async () => {
    const repo = new MemoryRepository({ clock: () => new Date('2026-12-09T08:00:00Z') })
    const server = {
      id: 'c1',
      kind: 'expense',
      name: 'Ăn',
      icon: 'dots',
      color: 1,
      sortOrder: 1,
      hidden: false,
      updatedAt: '2026-12-09T09:00:00.123456+00:00',
      deletedAt: null,
    } as const
    await repo.applyRemote('categories', [server])
    const edited = await repo.updateCategory('c1', { name: 'Uống' })
    expect(Date.parse(edited.updatedAt)).toBeGreaterThan(Date.parse(server.updatedAt))
  })
})

describe('invite link', () => {
  const code = 'a'.repeat(20)

  it('carries the inviter name without disturbing the code', () => {
    const link = inviteLink(code, 'Lan Anh / #1 100%')
    expect(parseInviteCode(link)).toBe(code)
    expect(parseInviterName(link)).toBe('Lan Anh    1 100%')
  })

  it('still reads a link without a name', () => {
    const link = inviteLink(code)
    expect(parseInviteCode(link)).toBe(code)
    expect(parseInviterName(link)).toBe('')
  })
})
