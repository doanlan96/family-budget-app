import type { Uuid } from './types'

/** Source of new row ids. Injected so tests get predictable ids. */
export type IdGenerator = () => Uuid

const HEX = '0123456789abcdef'

function randomBytes(): Uint8Array {
  const bytes = new Uint8Array(16)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
    return bytes
  }
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  return bytes
}

function uuidFromBytes(bytes: Uint8Array): Uuid {
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  let out = ''
  bytes.forEach((byte, index) => {
    if (index === 4 || index === 6 || index === 8 || index === 10) out += '-'
    out += HEX.charAt(byte >> 4) + HEX.charAt(byte & 0x0f)
  })
  return out
}

/** RFC 4122 v4. `crypto.randomUUID` needs a secure context; older WebViews lack it. */
export const newUuid: IdGenerator = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return uuidFromBytes(randomBytes())
}
