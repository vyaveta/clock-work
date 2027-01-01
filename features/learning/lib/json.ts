/** Reading the JSON an AI writes as plain text, for models that can't be given a schema. Pure. */

/** The first JSON object in a model's answer, around which it may have written reasoning, prose or a code fence. */
export function extractJson(text: string): unknown {
  const answer = text.replace(/<think>[\s\S]*?<\/think>/gi, "")
  const start = answer.indexOf("{")
  const end = answer.lastIndexOf("}")
  if (start < 0 || end <= start) return undefined
  const slice = answer.slice(start, end + 1)
  for (const candidate of [
    slice,
    // A comma before a closing bracket is the commonest slip.
    slice.replace(/,\s*([}\]])/g, "$1"),
  ]) {
    try {
      return JSON.parse(candidate) as unknown
    } catch {
      // Try the next reading.
    }
  }
  return undefined
}

export type JsonShape = {
  type?: string | string[]
  properties?: Record<string, JsonShape>
  items?: JsonShape
}

/**
 * A model that was only told the shape often leaves out empty lists or writes a number as text. This fills those in,
 * so a good answer isn't thrown away over a missing "[]". Whatever it can't make sense of is left for validation.
 */
export function fillMissing(shape: JsonShape, value: unknown): unknown {
  switch (shape.type) {
    case "object": {
      if (!value || typeof value !== "object" || Array.isArray(value))
        return value
      const source = value as Record<string, unknown>
      return Object.fromEntries(
        Object.entries(shape.properties ?? {}).map(([key, property]) => [
          key,
          fillMissing(property, source[key]),
        ])
      )
    }
    case "array": {
      if (value === undefined || value === null) return []
      return Array.isArray(value)
        ? value.map((item) => fillMissing(shape.items ?? {}, item))
        : value
    }
    case "string": {
      if (value === undefined || value === null) return ""
      if (Array.isArray(value)) return value.join("\n")
      return typeof value === "object" ? value : String(value)
    }
    case "number":
    case "integer": {
      const number = Number(value)
      return Number.isFinite(number) ? number : 0
    }
    default:
      return value
  }
}

/* Answers of a talk, where the words matter most: as much as possible is read from one that is broken. */

/** A line break inside a text is the commonest mistake: JSON wants it written as \n. */
function mendBreaks(json: string) {
  let inText = false
  let mended = ""
  for (let at = 0; at < json.length; at++) {
    const char = json[at]
    if (inText && char === "\\") {
      mended += char + (json[++at] ?? "")
      continue
    }
    if (char === '"') inText = !inText
    mended +=
      inText && char === "\n" ? "\\n" : inText && char < " " ? " " : char
  }
  return mended
}

/** Closes what an answer that was cut off left open, without the piece it stopped in. */
function closeUp(json: string): unknown {
  let open: string[] = []
  let inText = false
  let whole = ""
  for (let at = 0; at < json.length; at++) {
    const char = json[at]
    if (inText) {
      if (char === "\\") at++
      else if (char === '"') inText = false
    } else if (char === '"') inText = true
    else if (char === "{") open = ["}", ...open]
    else if (char === "[") open = ["]", ...open]
    else if (char === "}" || char === "]") {
      open = open.slice(1)
      whole = json.slice(0, at + 1) + open.join("")
    }
  }
  try {
    return JSON.parse(whole)
  } catch {
    return undefined
  }
}

/** What stands behind one name, in an answer that isn't JSON as a whole. */
function partOf(json: string, name: string): string {
  const [, found] =
    new RegExp(`"${name}"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")`).exec(json) ?? []
  try {
    return found ? String(JSON.parse(found)) : ""
  } catch {
    return ""
  }
}

/**
 * An answer that should be one JSON object, however it was broken. `main` names the part with the words: it is all that
 * is left of an answer that can't be read as a whole, or of one that isn't JSON at all.
 */
export function readLoosely(answer: string, main: string): unknown {
  const text = answer.replace(/<think>[\s\S]*?<\/think>/gi, "").trim()
  const start = text.indexOf("{")
  if (start < 0) return { [main]: text }
  const json = mendBreaks(text.slice(start))
  return extractJson(json) ?? closeUp(json) ?? { [main]: partOf(json, main) }
}
