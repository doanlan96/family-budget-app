/**
 * Hands a generated file to the person: the system share sheet where it takes files (an installed
 * iOS app has no usable download), otherwise a normal download.
 */
export type ShareOutcome = 'shared' | 'downloaded' | 'cancelled'

/** Revoking at once can cancel the download on some browsers. */
const REVOKE_DELAY_MS = 60_000

function canShareFile(file: File): boolean {
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function')
    return false
  return navigator.canShare({ files: [file] })
}

function download(file: File): void {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS)
}

export async function shareOrDownload(file: File): Promise<ShareOutcome> {
  if (canShareFile(file)) {
    try {
      await navigator.share({ files: [file] })
      return 'shared'
    } catch (error) {
      // The person closed the share sheet: do not push a download on them.
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
    }
  }
  download(file)
  return 'downloaded'
}
