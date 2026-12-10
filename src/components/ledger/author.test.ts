import { afterEach, describe, expect, it } from 'vitest'
import { authorInfo, setAuthorDirectory } from './author'

afterEach(() => setAuthorDirectory({ selfId: null, members: [] }))

describe('authorInfo', () => {
  it('is "B" for own rows before any account', () => {
    expect(authorInfo(null)).toEqual({ initial: 'B', name: 'Bạn', tone: 1 })
  })

  it('gives own unsynced and synced rows the same avatar once signed in', () => {
    setAuthorDirectory({ selfId: 'me', members: [{ userId: 'me', displayName: 'Lan' }] })
    expect(authorInfo(null)).toEqual(authorInfo('me'))
    expect(authorInfo(null)).toEqual({ initial: 'L', name: 'Bạn', tone: 1 })
  })
})
