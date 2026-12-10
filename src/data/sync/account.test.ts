import { describe, expect, it } from 'vitest'
import { createPhone, createWorld, signUpAndCreateHousehold } from '../../test/syncKit'
import { AccountService } from './account'
import { createStoreBinding } from './onboarding'

describe('AccountService', () => {
  it('stops the previous engine when another user appears, even if onboarding then fails', async () => {
    const world = createWorld()
    const other = await createPhone(world, 'o')
    await signUpAndCreateHousehold(other, 'other@example.com')
    const phone = await createPhone(world, 'p')
    const service = new AccountService({
      remote: phone.remote,
      store: phone.repo,
      binding: createStoreBinding(phone.repo),
      env: phone.env,
      theme: {
        snapshot: () => ({ preset: 'slate', scheme: 'auto', customAccent: '#000000' }),
        applyRemote: () => true,
        setSyncAdapter: () => undefined,
      },
    })
    await service.restore()
    await service.signUp({ email: 'me@example.com', password: 'secret-pass', displayName: 'me' })
    await service.createHousehold('Nhà mình')
    await service.syncNow()
    expect(service.getSyncState().status).toBe('idle')
    expect(service.getState().boundUserId).toBe(service.getState().user?.id)

    await expect(service.signIn('other@example.com', 'secret-pass')).rejects.toMatchObject({
      code: 'account_mismatch',
    })
    expect(service.getSyncState().status).toBe('disabled')
    await service.dispose()
  })
})
