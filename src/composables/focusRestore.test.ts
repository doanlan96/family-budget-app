import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { createRouter, createWebHistory, RouterView } from 'vue-router'
import { useBackClosable } from './useBackClosable'
import { useRouteFocus } from './useRouteFocus'

// Real router + real window.history (no mocks): closing an overlay must not steal focus.
const isOpen = ref(false)

const Screen = defineComponent({
  setup() {
    useBackClosable(isOpen)
    return () =>
      h('main', [
        h('h1', { tabindex: -1 }, 'Title'),
        h('button', { id: 'opener', onClick: () => (isOpen.value = true) }, 'open'),
        isOpen.value ? h('div', { id: 'sheet' }, 'sheet') : null,
      ])
  },
})

const Root = defineComponent({
  setup() {
    useRouteFocus(router)
    return () => h(RouterView)
  },
})

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: Screen },
    { path: '/other', component: Screen },
  ],
})

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  isOpen.value = false
})

describe('overlay close and focus (real router + history)', () => {
  it('returns focus to the opener and does not jump to the <h1>', async () => {
    await router.push('/')
    await router.isReady()
    const wrapper = mount(Root, { attachTo: document.body, global: { plugins: [router] } })
    await flushPromises()

    const opener = wrapper.get<HTMLButtonElement>('#opener').element
    opener.focus()
    const depthBefore = window.history.length
    await opener.click()
    await flushPromises()
    expect(wrapper.find('#sheet').exists()).toBe(true)
    expect(window.history.length).toBe(depthBefore + 1)

    isOpen.value = false // closed by a button, not by the back gesture
    await flushPromises()
    await wait(50) // let history.back() and its popstate settle
    await flushPromises()

    expect(wrapper.find('#sheet').exists()).toBe(false)
    expect(router.currentRoute.value.fullPath).toBe('/')
    expect(document.activeElement).toBe(opener)
    wrapper.unmount()
  })

  it('still moves focus to the <h1> on a real route change', async () => {
    await router.push('/')
    const wrapper = mount(Root, { attachTo: document.body, global: { plugins: [router] } })
    await flushPromises()
    await router.push('/other')
    await flushPromises()
    expect(document.activeElement?.tagName).toBe('H1')
    wrapper.unmount()
  })
})
