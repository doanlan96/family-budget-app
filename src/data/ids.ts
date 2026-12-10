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

/** `version` is the RFC 9562 version nibble: 4 = random, 8 = custom (our name-based ids). */
function uuidFromBytes(bytes: Uint8Array, version: 4 | 8): Uuid {
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | (version << 4)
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
  return uuidFromBytes(randomBytes(), 4)
}

const FNV_OFFSET = 0x6c62272e07bb014262b821756295c58dn
const FNV_PRIME = 0x0000000001000000000000000000013bn

/** FNV-1a, 128 bit. Not cryptographic: it only has to be stable and the same on every phone. */
function hash128(text: string): Uint8Array {
  let hash = FNV_OFFSET
  for (const byte of new TextEncoder().encode(text)) {
    hash = BigInt.asUintN(128, (hash ^ BigInt(byte)) * FNV_PRIME)
  }
  return Uint8Array.from({ length: 16 }, (_, i) => Number((hash >> BigInt(120 - i * 8)) & 0xffn))
}

/** The id of a generated recurring item: the same (rule, date) gives the same id everywhere. */
export function occurrenceId(ruleId: Uuid, date: string): Uuid {
  return uuidFromBytes(hash128(`${ruleId}|${date}`), 8)
}
