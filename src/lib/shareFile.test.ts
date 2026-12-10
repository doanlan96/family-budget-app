import { afterEach, describe, expect, it, vi } from 'vitest'
import { shareOrDownload } from './shareFile'

const file = new File(['a'], 'a.csv', { type: 'text/csv' })

function stubShare(share: () => Promise<void>, canShare = true): void {
  vi.stubGlobal('navigator', { share, canShare: () => canShare })
}

function spyDownload() {
  return vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('shareOrDownload', () => {
  it('shares the file when the browser takes files', async () => {
    const share = vi.fn(() => Promise.resolve())
    stubShare(share)
    const click = spyDownload()
    expect(await shareOrDownload(file)).toBe('shared')
    expect(share).toHaveBeenCalledWith({ files: [file] })
    expect(click).not.toHaveBeenCalled()
  })

  it('downloads when files cannot be shared', async () => {
    stubShare(() => Promise.resolve(), false)
    const click = spyDownload()
    expect(await shareOrDownload(file)).toBe('downloaded')
    expect(click).toHaveBeenCalledOnce()
  })

  it('does nothing more when the share sheet is closed', async () => {
    stubShare(() => Promise.reject(new DOMException('closed', 'AbortError')))
    const click = spyDownload()
    expect(await shareOrDownload(file)).toBe('cancelled')
    expect(click).not.toHaveBeenCalled()
  })

  it('falls back to a download when sharing is refused', async () => {
    stubShare(() => Promise.reject(new DOMException('no', 'NotAllowedError')))
    const click = spyDownload()
    expect(await shareOrDownload(file)).toBe('downloaded')
    expect(click).toHaveBeenCalledOnce()
  })
})
