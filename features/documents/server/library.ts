import "server-only"
import type { Database } from "@/features/databases/server/postgres"
import type { Passage } from "../lib/passages"
import type { Term } from "../lib/question"
import { keyOf, type Place, type Spot } from "../lib/rank"
import type { Message, Source } from "../types"

/**
 * What is kept in the person's own vector database: the passages of their files, with the numbers that say what each
 * is about, and their conversations. It has a schema to itself, so nothing else in the database is touched, and
 * Supabase doesn't offer it to the outside through its web API, which only shows the "public" one.
 *
 * Every function takes an open connection. See documentation/FILE_CHATS.md for the tables.
 */

const PASSAGES = "clock_work.passages"
const MESSAGES = "clock_work.messages"

const name = (identifier: string) => `"${identifier.replace(/"/g, '""')}"`

/** Where pgvector is. It can be in any schema, and a name without it is only found in some. */
async function vectorSchema({ query }: Database): Promise<string | null> {
  const [found] = await query<{ schema: string }>(
    `SELECT n.nspname AS schema FROM pg_extension e
     JOIN pg_namespace n ON n.oid = e.extnamespace WHERE e.extname = 'vector'`
  )
  return found ? name(found.schema) : null
}

async function isPrepared({ query }: Database) {
  const [found] = await query<{ ready: boolean }>(
    `SELECT to_regclass($1) IS NOT NULL AND to_regclass($2) IS NOT NULL AS ready`,
    [PASSAGES, MESSAGES]
  )
  return found.ready
}

/** Makes the tables, the first time. */
export async function prepare(database: Database) {
  const { query, together } = database
  if (await isPrepared(database)) return
  await together(async () => {
    // Two files can be added at once.
    await query(`SELECT pg_advisory_xact_lock(hashtext('clock_work'))`)
    if (!(await vectorSchema(database))) {
      // Supabase keeps its extensions apart from people's own tables.
      const [apart] = await query(
        `SELECT 1 FROM pg_namespace WHERE nspname = 'extensions'`
      )
      await query(
        `CREATE EXTENSION IF NOT EXISTS vector${apart ? " WITH SCHEMA extensions" : ""}`
      )
    }
    const schema = await vectorSchema(database)
    await query(`CREATE SCHEMA IF NOT EXISTS clock_work`)
    // No fixed size for the numbers: each service that makes them has its own.
    await query(
      `CREATE TABLE IF NOT EXISTS ${PASSAGES} (
         file_id text NOT NULL,
         position integer NOT NULL,
         page integer NOT NULL,
         heading text NOT NULL,
         content text NOT NULL,
         embedding ${schema}.vector,
         words tsvector GENERATED ALWAYS AS (to_tsvector('simple'::regconfig, heading || ' ' || content)) STORED,
         PRIMARY KEY (file_id, position)
       )`
    )
    await query(
      `CREATE INDEX IF NOT EXISTS passages_words ON ${PASSAGES} USING gin (words)`
    )
    await query(
      `CREATE TABLE IF NOT EXISTS ${MESSAGES} (
         id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
         conversation text NOT NULL,
         who text NOT NULL CHECK (who IN ('you', 'pika')),
         content text NOT NULL,
         answered_by text,
         sources jsonb,
         created_at timestamptz NOT NULL DEFAULT now()
       )`
    )
    await query(
      `CREATE INDEX IF NOT EXISTS messages_conversation ON ${MESSAGES} (conversation, id)`
    )
  })
}

/** Keeps some passages of a file. Sending the same ones again changes nothing. */
export const keepPassages = (
  { query }: Database,
  file: string,
  passages: Passage[]
) =>
  query(
    `INSERT INTO ${PASSAGES} (file_id, position, page, heading, content)
     SELECT $1, * FROM unnest($2::int[], $3::int[], $4::text[], $5::text[])
     ON CONFLICT (file_id, position) DO UPDATE
     SET page = EXCLUDED.page, heading = EXCLUDED.heading, content = EXCLUDED.content, embedding = NULL`,
    [
      file,
      passages.map(({ position }) => position),
      passages.map(({ page }) => page),
      passages.map(({ heading }) => heading),
      passages.map(({ content }) => content),
    ]
  )

export type Tally = { passages: number; characters: number; embedded: number }

export async function tally({ query }: Database, file: string): Promise<Tally> {
  const [found] = await query<Record<keyof Tally, string>>(
    `SELECT count(*) AS passages, coalesce(sum(length(content)), 0) AS characters, count(embedding) AS embedded
     FROM ${PASSAGES} WHERE file_id = $1`,
    [file]
  )
  return {
    passages: Number(found.passages),
    characters: Number(found.characters),
    embedded: Number(found.embedded),
  }
}

/** The next passages of a file that have no numbers yet. */
export const withoutNumbers = (
  { query }: Database,
  file: string,
  most: number
) =>
  query<{ position: number; heading: string; content: string }>(
    `SELECT position, heading, content FROM ${PASSAGES}
     WHERE file_id = $1 AND embedding IS NULL ORDER BY position LIMIT $2`,
    [file, most]
  )

/** Six digits are as exact as pgvector keeps them. */
const written = (vector: number[]) =>
  `[${vector.map((value) => Number(value.toPrecision(6))).join(",")}]`

export async function keepNumbers(
  database: Database,
  file: string,
  vectors: { position: number; vector: number[] }[]
) {
  const schema = await vectorSchema(database)
  await database.query(
    `UPDATE ${PASSAGES} p SET embedding = v.vector::${schema}.vector
     FROM unnest($2::int[], $3::text[]) AS v(position, vector)
     WHERE p.file_id = $1 AND p.position = v.position`,
    [
      file,
      vectors.map(({ position }) => position),
      vectors.map(({ vector }) => written(vector)),
    ]
  )
}

/** Before another service starts on a file: its numbers mean something else. */
export const dropNumbers = ({ query }: Database, file: string) =>
  query(
    `UPDATE ${PASSAGES} SET embedding = NULL WHERE file_id = $1 AND embedding IS NOT NULL`,
    [file]
  )

/** Every passage of these files, without its text. */
export const spotsOf = ({ query }: Database, files: string[]) =>
  query<Spot>(
    `SELECT file_id AS file, position, page, heading, octet_length(content) AS size
     FROM ${PASSAGES} WHERE file_id = ANY($1::text[])
     ORDER BY array_position($1::text[], file_id), position`,
    [files]
  )

/** The passages closest in meaning to a question. All of them are compared: there are never enough to need an index. */
export async function nearest(
  database: Database,
  files: string[],
  vector: number[],
  most: number
): Promise<Place[]> {
  const schema = await vectorSchema(database)
  return database.query<Place>(
    `SELECT file_id AS file, position FROM ${PASSAGES}
     WHERE file_id = ANY($1::text[]) AND embedding IS NOT NULL
     ORDER BY embedding OPERATOR(${schema}.<=>) $2::${schema}.vector LIMIT $3`,
    [files, written(vector), most]
  )
}

/** The passages that have some of these words, and which ones. */
export const matching = (
  { query }: Database,
  files: string[],
  terms: Term[]
): Promise<(Place & { found: number[] })[]> =>
  terms.length
    ? query(
        `SELECT p.file_id AS file, p.position, array_agg(t.n::int) AS found
         FROM unnest($2::text[], $3::text[]) WITH ORDINALITY AS t(query, part, n)
         JOIN ${PASSAGES} p ON p.file_id = ANY($1::text[]) AND (
           (t.query IS NOT NULL AND p.words @@ t.query::tsquery) OR
           (t.part IS NOT NULL AND strpos(lower(p.content), t.part) > 0)
         )
         GROUP BY p.file_id, p.position`,
        [files, terms.map((term) => term.query), terms.map((term) => term.part)]
      )
    : Promise.resolve([])

/** The text of these passages, by where they are. */
export async function textsOf(
  { query }: Database,
  places: Place[]
): Promise<Map<string, string>> {
  if (!places.length) return new Map()
  const rows = await query<Place & { content: string }>(
    `SELECT file_id AS file, position, content FROM ${PASSAGES}
     WHERE (file_id, position) IN (SELECT * FROM unnest($1::text[], $2::int[]))`,
    [places.map(({ file }) => file), places.map(({ position }) => position)]
  )
  return new Map(rows.map((row) => [keyOf(row), row.content]))
}

/** What is kept of a source: the text is in the database already. */
type KeptSource = Omit<Source, "text">

/** The end of a conversation, oldest first. */
export async function messagesOf(
  database: Database,
  conversation: string,
  most: number
): Promise<Message[]> {
  const rows = await database.query<{
    id: string
    who: Message["who"]
    content: string
    answered_by: string | null
    sources: KeptSource[] | null
  }>(
    `SELECT id, who, content, answered_by, sources FROM ${MESSAGES}
     WHERE conversation = $1 ORDER BY id DESC LIMIT $2`,
    [conversation, most]
  )
  return rows.reverse().map(({ id, who, content, answered_by, sources }) => ({
    id: Number(id),
    who,
    text: content,
    ...(answered_by ? { by: answered_by } : {}),
    ...(sources
      ? { sources: sources.map((source) => ({ ...source, text: null })) }
      : {}),
  }))
}

/** The same, with what the passages behind each answer say. */
export async function conversationOf(
  database: Database,
  conversation: string,
  most: number
): Promise<Message[]> {
  const messages = await messagesOf(database, conversation, most)
  const places = messages.flatMap(({ sources = [] }) => sources)
  const texts = await textsOf(database, places)
  return messages.map((message) => ({
    ...message,
    ...(message.sources
      ? {
          sources: message.sources.map((source) => ({
            ...source,
            text: texts.get(keyOf(source)) ?? null,
          })),
        }
      : {}),
  }))
}

/** Keeps a question and its answer. */
export const keepMessages = (
  { query }: Database,
  conversation: string,
  question: string,
  answer: { text: string; by: string | null; sources: KeptSource[] }
) =>
  query(
    `INSERT INTO ${MESSAGES} (conversation, who, content, answered_by, sources)
     VALUES ($1, 'you', $2, NULL, NULL), ($1, 'pika', $3, $4, $5::jsonb)`,
    [
      conversation,
      question,
      answer.text,
      answer.by,
      JSON.stringify(answer.sources),
    ]
  )

export const dropConversation = ({ query }: Database, conversation: string) =>
  query(`DELETE FROM ${MESSAGES} WHERE conversation = $1`, [conversation])

/** Takes a file out of the database, with the conversation about it. */
export async function dropFile(database: Database, file: string) {
  if (!(await isPrepared(database))) return
  await database.together(async () => {
    await database.query(`DELETE FROM ${PASSAGES} WHERE file_id = $1`, [file])
    await dropConversation(database, file)
  })
}
