import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import AmountDisplay from './AmountDisplay.vue'

describe('AmountDisplay', () => {
  it('shows the currency sign once, next to a number without it', () => {
    const wrapper = mount(AmountDisplay, { props: { kind: 'expense', digits: '45000' } })
    expect(wrapper.get('.add-amount__num').text()).toBe('45.000')
    const visible = wrapper.findAll('[aria-hidden="true"]').map((part) => part.text())
    expect(visible.join('').split('₫')).toHaveLength(2)
  })
})
