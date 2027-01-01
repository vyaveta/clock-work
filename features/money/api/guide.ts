/** The API in words and as OpenAPI, to hand to whoever builds the other app. Written from the list of endpoints. Pure. */
import z from "zod"
import {
  API_PATH,
  ENDPOINTS,
  ERRORS,
  PER_MINUTE,
  type Endpoint,
} from "./endpoints"

type Shape = {
  type?: string | string[]
  description?: string
  format?: string
  enum?: unknown[]
  properties?: Record<string, Shape>
  required?: string[]
  items?: Shape
  anyOf?: Shape[]
  $ref?: string
}

export const shapeOf = (schema: z.ZodType, io: "input" | "output") =>
  z.toJSONSchema(schema, {
    io,
    target: "openapi-3.0",
    unrepresentable: "any",
  }) as Shape

export type Field = {
  name: string
  type: string
  isNeeded: boolean
  about: string
}

const typeOf = (shape: Shape): string => {
  if (shape.anyOf)
    return shape.anyOf
      .map(typeOf)
      .filter((type) => type !== "null" && type !== "unknown")
      .join(" or ")
  if (shape.enum) return shape.enum.map(String).join(" | ")
  if (shape.format === "date") return "date"
  return [shape.type ?? "unknown"].flat().join(" or ")
}

/** The fields of something that is sent, for a table. */
export function fieldsOf(schema: z.ZodType | undefined): Field[] {
  if (!schema) return []
  const { properties = {}, required = [] } = shapeOf(schema, "input")
  return Object.entries(properties).map(([name, shape]) => ({
    name,
    type: typeOf(shape),
    isNeeded: required.includes(name),
    about:
      shape.description ??
      shape.anyOf?.find(({ description }) => description)?.description ??
      "",
  }))
}

const json = (value: unknown) => JSON.stringify(value, null, 2)

/** The call in an example, for a terminal. */
export function curlOf(
  { method, path, example }: Endpoint,
  base: string,
  key = "$CLOCK_WORK_KEY"
) {
  return [
    `curl ${method === "GET" ? "" : `-X ${method} `}"${base}${API_PATH}${example.path ?? path}"`,
    `-H "Authorization: Bearer ${key}"`,
    ...(example.body
      ? [`-H "Content-Type: application/json"`, `-d '${json(example.body)}'`]
      : []),
  ].join(" \\\n  ")
}

/** A whole sync in a few lines, for the start. */
export const startCode = (
  base: string
) => `// Keep the key on your server. Never put it in an app or a web page.
const BASE = "${base}${API_PATH}"

async function clockWork(path, { method = "GET", body } = {}) {
  const response = await fetch(BASE + path, {
    method,
    headers: {
      Authorization: \`Bearer \${process.env.CLOCK_WORK_KEY}\`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body && JSON.stringify(body),
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error.message)
  return result
}

// 1. When something is paid in your app, send it. Sending it again is safe.
export const paymentAdded = (payment) =>
  clockWork("/payments", {
    method: "POST",
    body: {
      external_id: payment.id,
      payee_name: payment.to, // "Dentist"
      amount: payment.amount, // 1000
      date: payment.date, // "2026-06-20"
      time: payment.time, // "18:20"
      method: "Google Pay",
      upi_transaction_id: payment.upiId,
    },
  })

// 2. Every few minutes, ask what changed in Clock Work, and keep the cursor.
export async function sync(cursor, save) {
  for (;;) {
    const ask = new URLSearchParams({ include_deleted: "true" })
    if (cursor) ask.set("cursor", cursor)
    const { data, next_cursor, has_more } = await clockWork(\`/payments?\${ask}\`)
    for (const payment of data) await save(payment) // by payment.id; payment.deleted says it is gone
    cursor = next_cursor
    if (!has_more) return cursor
  }
}`

export const RULES = [
  "Amounts are in the currency's main unit, so 1000.5 is one thousand rupees and fifty paise. `GET /me` says which currency.",
  "Dates are days on the payer's calendar, like `2026-06-20`. Times have no time zone: they are what the receipt shows.",
  "Send `external_id`, your own ID for a payment. A retry with the same one never makes a second payment.",
  "A transaction ID is saved once. When Pika read the screenshot first, you get that payment back, with `created: false`.",
  "A payment without `month` counts for the oldest month that is still open. Send `month` when the payer said which one.",
  `A key may make ${PER_MINUTE} requests a minute.`,
  "Call the API from your server. It has no CORS headers, so a web page can't call it, and a key in a page would be everybody's.",
]

const table = (fields: Field[]) =>
  [
    "| Field | Type | Needed | What it is |",
    "| --- | --- | --- | --- |",
    ...fields.map(
      ({ name, type, isNeeded, about }) =>
        `| \`${name}\` | ${type.replace(/\|/g, "\\|")} | ${isNeeded ? "yes" : ""} | ${about.replace(/\|/g, "\\|")} |`
    ),
  ].join("\n")

/** Everything on a few pages of Markdown. */
export function markdownGuide(base: string) {
  const sections = ENDPOINTS.map((endpoint) => {
    const { method, path, title, about, writes, query, body, example, status } =
      endpoint
    return [
      `### ${title}`,
      `\`${method} ${API_PATH}${path}\`${writes ? " (needs a key that can write)" : ""}`,
      about,
      query && `Query:\n\n${table(fieldsOf(query))}`,
      body && `Body:\n\n${table(fieldsOf(body))}`,
      `\`\`\`bash\n${curlOf(endpoint, base)}\n\`\`\``,
      `Answers with ${status}:\n\n\`\`\`json\n${json(example.answer)}\n\`\`\``,
    ]
      .filter(Boolean)
      .join("\n\n")
  })
  return [
    "# Clock Work money API",
    "Connects another money app to the payments in Clock Work. What is paid in one shows up in the other, and Pika knows it too.",
    "## Before you start",
    `Every address starts with \`${base}${API_PATH}\`. Every request needs the key you were given:\n\n\`\`\`\nAuthorization: Bearer cwk_…\n\`\`\`\n\nA key opens the payments of the person who made it, and nothing else of Clock Work. Keep it on your server.`,
    `## Good to know\n\n${RULES.map((rule) => `- ${rule}`).join("\n")}`,
    `## Start with this\n\n\`\`\`js\n${startCode(base)}\n\`\`\``,
    "## What you can call",
    ...sections,
    "## When something goes wrong",
    `An error looks like this:\n\n\`\`\`json\n${json({ error: { code: "not_found", message: "There is no such payment." } })}\n\`\`\``,
    [
      "| Status | Code | What it means |",
      "| --- | --- | --- |",
      ...ERRORS.map(
        ({ status, code, about }) => `| ${status} | \`${code}\` | ${about} |`
      ),
    ].join("\n"),
  ].join("\n\n")
}

/** For Postman, Insomnia and generators. */
export function openApi(base: string) {
  const failure = {
    description: "What went wrong",
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["error"],
          properties: {
            error: {
              type: "object",
              required: ["code", "message"],
              properties: {
                code: {
                  type: "string",
                  enum: [...ERRORS.map(({ code }) => code), "server_error"],
                },
                message: { type: "string" },
              },
            },
          },
        },
      },
    },
  }
  const paths: Record<string, Record<string, unknown>> = {}
  for (const endpoint of ENDPOINTS) {
    const { id, method, path, title, about, query, body, answer, example } =
      endpoint
    const queryShape = query && shapeOf(query, "input")
    const operation = {
      operationId: id,
      summary: title,
      description: about,
      parameters: [
        ...(path.includes("{id}")
          ? [
              {
                name: "id",
                in: "path",
                required: true,
                schema: { type: "string" },
              },
            ]
          : []),
        ...Object.entries(queryShape?.properties ?? {}).map(
          ([name, { description, ...schema }]) => ({
            name,
            in: "query",
            required: queryShape?.required?.includes(name) ?? false,
            description,
            schema,
          })
        ),
      ],
      ...(body
        ? {
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: shapeOf(body, "input"),
                  example: example.body,
                },
              },
            },
          }
        : {}),
      responses: {
        [endpoint.status]: {
          description: "Done",
          content: {
            "application/json": {
              schema: inlined(shapeOf(answer, "output")),
              example: example.answer,
            },
          },
        },
        default: failure,
      },
    }
    paths[path] = { ...paths[path], [method.toLowerCase()]: operation }
  }
  return {
    openapi: "3.0.3",
    info: {
      title: "Clock Work money API",
      version: "1",
      description: RULES.join("\n\n"),
    },
    servers: [{ url: `${base}${API_PATH}` }],
    security: [{ key: [] }],
    components: {
      securitySchemes: { key: { type: "http", scheme: "bearer" } },
    },
    paths,
  }
}

/** A schema with what it refers to written out, as references only work inside the schema they were made for. */
function inlined(shape: Shape): Shape {
  const named =
    (shape as { definitions?: Record<string, Shape> }).definitions ??
    (shape as { $defs?: Record<string, Shape> }).$defs ??
    {}
  const walk = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(walk)
    if (!value || typeof value !== "object") return value
    const { $ref, ...rest } = value as Shape
    if ($ref) return walk(named[$ref.split("/").at(-1)!])
    return Object.fromEntries(
      Object.entries(rest)
        .filter(
          ([name]) =>
            !["definitions", "$defs", "$schema", "id"].includes(name) ||
            (name === "id" &&
              typeof (rest as Record<string, unknown>)[name] !== "string")
        )
        .map(([name, one]) => [name, walk(one)])
    )
  }
  return walk(shape) as Shape
}
