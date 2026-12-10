// @vitest-environment node
import { fileURLToPath } from 'node:url'
import { compile } from 'sass'
import { describe, expect, it } from 'vitest'

describe('invite actions', () => {
  it('never breaks a button label such as "Sao chép link" onto two lines', () => {
    const { css } = compile(fileURLToPath(new URL('./main.scss', import.meta.url)))
    expect(css).toMatch(/\.invite__actions \.btn \{[^}]*white-space: nowrap;/)
    expect(css).toMatch(/\.invite__actions \{[^}]*flex-wrap: wrap;/)
  })
})
