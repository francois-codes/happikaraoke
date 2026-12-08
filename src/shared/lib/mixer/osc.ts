/**
 * Minimal OSC 1.0 codec (what the X Air / X32 consoles speak over UDP): int32 `i`, float32 `f`,
 * string `s` and blob `b` arguments. Server-side only (uses Buffer).
 */
export type OscArg = { type: 'i'; value: number } | { type: 'f'; value: number } | { type: 's'; value: string } | { type: 'b'; value: Buffer }

export interface OscMessage {
  address: string
  args: OscArg[]
}

function padded(text: string): Buffer {
  const raw = Buffer.from(text, 'utf8')
  const size = Math.ceil((raw.length + 1) / 4) * 4
  const out = Buffer.alloc(size)
  raw.copy(out)
  return out
}

export function encodeOsc(address: string, args: OscArg[] = []): Buffer {
  const parts: Buffer[] = [padded(address), padded(',' + args.map((a) => a.type).join(''))]
  for (const arg of args) {
    if (arg.type === 'i') {
      const b = Buffer.alloc(4)
      b.writeInt32BE(Math.round(arg.value))
      parts.push(b)
    } else if (arg.type === 'f') {
      const b = Buffer.alloc(4)
      b.writeFloatBE(arg.value)
      parts.push(b)
    } else if (arg.type === 's') {
      parts.push(padded(arg.value))
    } else {
      const size = Buffer.alloc(4)
      size.writeInt32BE(arg.value.length)
      const data = Buffer.alloc(Math.ceil(arg.value.length / 4) * 4)
      arg.value.copy(data)
      parts.push(size, data)
    }
  }
  return Buffer.concat(parts)
}

function readString(buf: Buffer, offset: number): { value: string; next: number } {
  let end = offset
  while (end < buf.length && buf[end] !== 0) end++
  return { value: buf.toString('utf8', offset, end), next: Math.ceil((end + 1) / 4) * 4 }
}

/** Decodes one OSC message; returns null for anything malformed (bundles are not used by the consoles). */
export function decodeOsc(buf: Buffer): OscMessage | null {
  try {
    const addr = readString(buf, 0)
    if (!addr.value.startsWith('/')) return null
    const args: OscArg[] = []
    if (addr.next >= buf.length) return { address: addr.value, args }
    const tags = readString(buf, addr.next)
    if (!tags.value.startsWith(',')) return { address: addr.value, args }
    let offset = tags.next
    for (const tag of tags.value.slice(1)) {
      if (tag === 'i') {
        args.push({ type: 'i', value: buf.readInt32BE(offset) })
        offset += 4
      } else if (tag === 'f') {
        args.push({ type: 'f', value: buf.readFloatBE(offset) })
        offset += 4
      } else if (tag === 's') {
        const s = readString(buf, offset)
        args.push({ type: 's', value: s.value })
        offset = s.next
      } else if (tag === 'b') {
        const size = buf.readInt32BE(offset)
        args.push({ type: 'b', value: buf.subarray(offset + 4, offset + 4 + size) })
        offset += 4 + Math.ceil(size / 4) * 4
      } else {
        return null
      }
    }
    return { address: addr.value, args }
  } catch {
    return null
  }
}

export const oscFloat = (value: number): OscArg => ({ type: 'f', value })
export const oscInt = (value: number): OscArg => ({ type: 'i', value })
export const oscString = (value: string): OscArg => ({ type: 's', value })
