/** Reading the few files that are needed out of a zip, which is what a Word file is. */

type Entry = {
  method: number
  packed: number
  size: number
  /** Where its own header starts. */
  at: number
}

const END = 0x06054b50
const LISTED = 0x02014b50
const LOCAL = 0x04034b50

/** More than this in one part of a Word file is not a document but a trap: a small file that unpacks without end. */
const MOST = 150 * 1024 * 1024

export type Archive = {
  names: string[]
  /** The text of a file in it. Null when it isn't there. */
  text: (name: string) => Promise<string | null>
}

/** Null when it is no zip, or a damaged one. */
export function openZip(data: Uint8Array<ArrayBuffer>): Archive | null {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  // The list of what is inside is at the end, before a comment of at most 64 kB.
  let end = data.length - 22
  const first = Math.max(0, end - 0xffff)
  while (end >= first && view.getUint32(end, true) !== END) end--
  if (end < first || end < 0) return null

  const entries = new Map<string, Entry>()
  const read = new TextDecoder()
  try {
    let at = view.getUint32(end + 16, true)
    for (let left = view.getUint16(end + 10, true); left > 0; left--) {
      if (view.getUint32(at, true) !== LISTED) return null
      const name = view.getUint16(at + 28, true)
      const extra = view.getUint16(at + 30, true)
      const comment = view.getUint16(at + 32, true)
      entries.set(
        read
          .decode(data.subarray(at + 46, at + 46 + name))
          .replace(/^\/|\\/g, (sign) => (sign === "\\" ? "/" : "")),
        {
          method: view.getUint16(at + 10, true),
          packed: view.getUint32(at + 20, true),
          size: view.getUint32(at + 24, true),
          at: view.getUint32(at + 42, true),
        }
      )
      at += 46 + name + extra + comment
    }
  } catch {
    return null
  }

  return {
    names: [...entries.keys()],
    text: async (name) => {
      const entry = entries.get(name)
      if (!entry) return null
      if (entry.size > MOST) throw new RangeError("Too large")
      if (view.getUint32(entry.at, true) !== LOCAL)
        throw new RangeError("Damaged")
      const start =
        entry.at +
        30 +
        view.getUint16(entry.at + 26, true) +
        view.getUint16(entry.at + 28, true)
      const packed = data.subarray(start, start + entry.packed)
      if (entry.method === 0) return read.decode(packed)
      if (entry.method !== 8) throw new RangeError("Unknown packing")
      return unpack(packed)
    },
  }
}

async function unpack(packed: Uint8Array<ArrayBuffer>): Promise<string> {
  const stream = new Blob([packed])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"))
    .getReader()
  const decoder = new TextDecoder()
  let text = ""
  let size = 0
  for (;;) {
    const { done, value } = await stream.read()
    if (done) return text + decoder.decode()
    size += value.length
    // What it says about its own size can be a lie.
    if (size > MOST) {
      await stream.cancel()
      throw new RangeError("Too large")
    }
    text += decoder.decode(value, { stream: true })
  }
}
