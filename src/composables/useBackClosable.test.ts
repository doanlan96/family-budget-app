import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick, ref } from 'vue'
import { useBackClosable } from './useBackClosable'

function mountWith(): { isOpen: ReturnType<typeof ref<boolean>>; unmount: () => void } {
  const isOpen = ref(false)
  const wrapper = mount(
    defineComponent({
      setup() {
        useBackClosable(isOpen as never)
        return () => null
      },
    }),
  )
  return { isOpen, unmount: () => wrapper.unmount() }
}

const pop = (): void => {
  window.dispatchEvent(new PopStateEvent('popstate'))
}

describe('useBackClosable', () => {
  const pushState = vi.spyOn(window.history, 'pushState')
  const back = vi.spyOn(window.history, 'back')

  beforeEach(() => {
    pushState.mockImplementation(() => undefined)
    back.mockImplementation(() => undefined)
  })
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('pushes one history entry while open and closes on back (popstate)', async () => {
    const { isOpen } = mountWith()
    isOpen.value = true
    await nextTick()
    expect(pushState).toHaveBeenCalledOnce()

    pop()
    expect(isOpen.value).toBe(false)
    await nextTick()
    // the entry was consumed by the back gesture: do not go back a second time
    expect(back).not.toHaveBeenCalled()
  })

  it('removes its history entry when closed by other means, ignoring that popstate', async () => {
    const { isOpen } = mountWith()
    isOpen.value = true
    await nextTick()
    isOpen.value = false
    await nextTick()
    expect(back).toHaveBeenCalledOnce()

    isOpen.value = true
    await nextTick()
    pop() // the popstate caused by our own history.back(): must not close the reopened sheet
    expect(isOpen.value).toBe(true)
  })

  it('does nothing on popstate while closed, and cleans up on unmount', async () => {
    const { isOpen, unmount } = mountWith()
    pop()
    expect(isOpen.value).toBe(false)
    expect(back).not.toHaveBeenCalled()

    isOpen.value = true
    await nextTick()
    unmount()
    expect(back).toHaveBeenCalledOnce()
    pop()
    expect(isOpen.value).toBe(true)
  })
})
