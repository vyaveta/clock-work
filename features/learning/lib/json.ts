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
