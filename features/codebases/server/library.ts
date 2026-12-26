import "server-only"
import {
  PostgresError,
  type Database,
} from "@/features/databases/server/postgres"
import { NO_FACTS, type Facts } from "../lib/facts"
import { VERSION, type FileIn, type Graph } from "../lib/graph"
import { readOverview } from "../lib/overview"
import {
  LEVELS,
  type Level,
  type Listed,
  type Note,
  type Stats,
  type TalkMessage,
} from "../types"

/**
 * What is kept in the person's own database: the files of their codebases, the map that was made of them, what an AI
 * explained, and what they asked. The tables are in the schema "clock_work", beside those of their files and quests, so
 * nothing else in the database is touched. `owner` is the account: two people can share a database without seeing each
 * other's code.
 *
 * Every function takes an open connection, and asks as much as it can at once: the database can be far away. See
 * documentation/CODEBASES.md for the tables.
 */

const CODEBASES = "clock_work.codebases"
const FILES = "clock_work.codebase_files"
const NOTES = "clock_work.codebase_notes"
const TALK = "clock_work.codebase_talk"

/** Messages of a talk that are kept. */
const TALK_KEPT = 200

/** Makes the tables. */
export const prepare = ({ query, together }: Database) =>
  together(async () => {
    // Two pages can be opened at once.
    await query(`SELECT pg_advisory_xact_lock(hashtext('clock_work'))`)
    await query(`CREATE SCHEMA IF NOT EXISTS clock_work`)
    await query(
      `CREATE TABLE IF NOT EXISTS ${CODEBASES} (
         id text PRIMARY KEY,
         owner text NOT NULL,
         name text NOT NULL,
         stats jsonb,
         graph jsonb,
         created_at timestamptz NOT NULL DEFAULT now(),
         updated_at timestamptz NOT NULL DEFAULT now()
       )`
    )
    await query(
      `CREATE INDEX IF NOT EXISTS codebases_owner ON ${CODEBASES} (owner, updated_at)`
    )
    await query(
      `CREATE TABLE IF NOT EXISTS ${FILES} (
         codebase text NOT NULL REFERENCES ${CODEBASES} (id) ON DELETE CASCADE,
         path text NOT NULL,
         hash text NOT NULL,
         content text NOT NULL,
         lines integer NOT NULL DEFAULT 0,
         facts jsonb,
         names tsvector,
         words tsvector,
         PRIMARY KEY (codebase, path)
       )`
    )
    await query(
      `CREATE TABLE IF NOT EXISTS ${NOTES} (
         codebase text NOT NULL REFERENCES ${CODEBASES} (id) ON DELETE CASCADE,
         target text NOT NULL,
         level text NOT NULL,
         made_of text NOT NULL,
         answered_by text NOT NULL,
         body jsonb NOT NULL,
         created_at timestamptz NOT NULL DEFAULT now(),
         PRIMARY KEY (codebase, target, level)
       )`
    )
    await query(
      `CREATE TABLE IF NOT EXISTS ${TALK} (
         id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
         codebase text NOT NULL REFERENCES ${CODEBASES} (id) ON DELETE CASCADE,
         who text NOT NULL CHECK (who IN ('you', 'pika')),
         content text NOT NULL,
         answered_by text,
         created_at timestamptz NOT NULL DEFAULT now()
       )`
    )
    await query(
      `CREATE INDEX IF NOT EXISTS codebase_talk_codebase ON ${TALK} (codebase, id)`
    )
  })

/** A table, or the whole schema, isn't there: the first time, or after the database was emptied from outside. */
const isMissing = (error: unknown) =>
  error instanceof PostgresError &&
  (error.code === "42P01" || error.code === "3F000")

/** Runs `work`, and makes the tables first where there are none. Looking every time would cost a trip each. */
export async function withTables<T>(
  database: Database,
  work: (database: Database) => Promise<T>
): Promise<T> {
  try {
    return await work(database)
  } catch (error) {
    if (!isMissing(error)) throw error
    await prepare(database)
    return work(database)
  }
}

/** Postgres takes no half characters in JSON, and no zeros. */
const json = (value: unknown) =>
  JSON.stringify(value, (_, part: unknown) =>
    typeof part === "string" ? part.toWellFormed().replaceAll("\0", "") : part
  )

/* Codebases */

export const listAll = ({ query }: Database, owner: string) =>
  query<Listed>(
    `SELECT id, name, stats, to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "updatedAt"
     FROM ${CODEBASES} WHERE owner = $1 ORDER BY updated_at DESC, id`,
    [owner]
  )

/** How many codebases an account has here. */
export async function count({ query }: Database, owner: string) {
  const [{ count }] = await query<{ count: number }>(
    `SELECT count(*)::int AS count FROM ${CODEBASES} WHERE owner = $1`,
    [owner]
  )
  return count
}

export const insert = (
  { query }: Database,
  owner: string,
  { id, name }: { id: string; name: string }
) =>
  query(`INSERT INTO ${CODEBASES} (id, owner, name) VALUES ($1, $2, $3)`, [
    id,
    owner,
    name,
  ])

/** False: it isn't theirs, or it is gone. */
export const rename = async (
  { query }: Database,
  owner: string,
  { id, name }: { id: string; name: string }
) =>
  (
    await query(
      `UPDATE ${CODEBASES} SET name = $3 WHERE id = $1 AND owner = $2 RETURNING id`,
      [id, owner, name]
    )
  ).length > 0

/** Takes it out with all that belongs to it. */
export const drop = ({ query }: Database, owner: string, id: string) =>
  query(`DELETE FROM ${CODEBASES} WHERE id = $1 AND owner = $2`, [id, owner])

export async function isTheirs({ query }: Database, owner: string, id: string) {
  const found = await query(
    `SELECT 1 FROM ${CODEBASES} WHERE id = $1 AND owner = $2`,
    [id, owner]
  )
  return found.length > 0
}

type NoteRow = {
  target: string
  level: string
  madeOf: string
  by: string
  body: unknown
}

function readNote({ target, level, madeOf, by, body }: NoteRow): Note[] {
  const found = LEVELS.find((one) => one === level)
  if (!found || !body || typeof body !== "object") return []
  const { kind, text, overview } = body as Record<string, unknown>
  const base = { target, level: found, madeOf, by }
  if (kind === "text" && typeof text === "string")
    return [{ ...base, body: { kind, text } }]
  const read = kind === "overview" ? readOverview(overview) : null
  return read ? [{ ...base, body: { kind: "overview", overview: read } }] : []
}

const NOTE = `json_build_object('target', target, 'level', level, 'madeOf', made_of, 'by', answered_by, 'body', body)`

/** All of a codebase that its page shows. Null: it isn't theirs, or it is gone. */
export async function open(
  { query }: Database,
  owner: string,
  id: string
): Promise<{
  name: string
  graph: Graph | null
  notes: Note[]
  talk: TalkMessage[]
} | null> {
  const [found] = await query<{
    name: string
    graph: Graph | null
    notes: NoteRow[]
    talk: TalkMessage[]
  }>(
    `SELECT name, graph,
       (SELECT coalesce(json_agg(${NOTE} ORDER BY target, level), '[]') FROM ${NOTES} WHERE codebase = c.id) AS notes,
       (SELECT coalesce(json_agg(json_build_object('id', t.id, 'who', t.who, 'content', t.content, 'by', t.answered_by) ORDER BY t.id), '[]')
        FROM (SELECT * FROM ${TALK} WHERE codebase = c.id ORDER BY id DESC LIMIT ${TALK_KEPT}) t) AS talk
     FROM ${CODEBASES} c WHERE id = $1 AND owner = $2`,
    [id, owner]
  )
  return found ? { ...found, notes: found.notes.flatMap(readNote) } : null
}

/** Only its map, for work that needs nothing else. */
export async function openGraph(
  { query }: Database,
  owner: string,
  id: string
): Promise<{ name: string; graph: Graph | null } | null> {
  const [found] = await query<{ name: string; graph: Graph | null }>(
    `SELECT name, graph FROM ${CODEBASES} WHERE id = $1 AND owner = $2`,
    [id, owner]
  )
  return found ?? null
}

export const saveGraph = (
  { query }: Database,
  id: string,
  { graph, stats }: { graph: Graph; stats: Stats }
) =>
  query(
    `UPDATE ${CODEBASES} SET graph = $2::jsonb, stats = $3::jsonb, updated_at = now() WHERE id = $1`,
    [id, json(graph), json(stats)]
  )

/* Files */

export type FileRow = {
  path: string
  hash: string
  content: string
  facts: Facts
  /** What to find it by: what is called something in it, and every other word. */
  names: string[]
  words: string[]
}

export const linesOf = (content: string) =>
  content.split("\n").length - (content.endsWith("\n") ? 1 : 0)

export const putFiles = ({ query }: Database, id: string, files: FileRow[]) =>
  query(
    `INSERT INTO ${FILES} (codebase, path, hash, content, lines, facts, names, words)
     SELECT $1, f.path, f.hash, f.content, f.lines, f.facts::jsonb,
            array_to_tsvector(string_to_array(f.names, ' ')), array_to_tsvector(string_to_array(f.words, ' '))
     FROM unnest($2::text[], $3::text[], $4::text[], $5::int[], $6::text[], $7::text[], $8::text[])
       AS f (path, hash, content, lines, facts, names, words)
     ON CONFLICT (codebase, path) DO UPDATE SET
       hash = excluded.hash, content = excluded.content, lines = excluded.lines, facts = excluded.facts,
       names = excluded.names, words = excluded.words`,
    [
      id,
      files.map(({ path }) => path),
      files.map(({ hash }) => hash),
      files.map(({ content }) => content),
      files.map(({ content }) => linesOf(content)),
      files.map(({ facts }) => json({ ...facts, v: VERSION })),
      files.map(({ names }) => names.join(" ")),
      files.map(({ words }) => words.join(" ")),
    ]
  )

/** Adds a piece to a file that is too long to be sent at once. Without a hash, it isn't whole yet. */
export const putPiece = (
  { query }: Database,
  id: string,
  { path, text, isFirst }: { path: string; text: string; isFirst: boolean }
) =>
  isFirst
    ? query(
        `INSERT INTO ${FILES} (codebase, path, hash, content) VALUES ($1, $2, '', $3)
         ON CONFLICT (codebase, path) DO UPDATE SET hash = '', content = excluded.content, facts = NULL`,
        [id, path, text]
      )
    : query(
        `UPDATE ${FILES} SET content = content || $3 WHERE codebase = $1 AND path = $2 AND hash = ''`,
        [id, path, text]
      )

/** What there is of each file, to tell which ones have changed. */
export const hashesOf = ({ query }: Database, id: string) =>
  query<{ path: string; hash: string }>(
    `SELECT path, hash FROM ${FILES} WHERE codebase = $1 AND hash <> '' ORDER BY path`,
    [id]
  )

/** Takes files out, and any that were never sent to their end. */
export const dropFiles = ({ query }: Database, id: string, paths: string[]) =>
  query(
    `DELETE FROM ${FILES} WHERE codebase = $1 AND (path = ANY($2::text[]) OR hash = '')`,
    [id, paths]
  )

/**
 * What is known about some files, for the map: those after `after`, in the order of their paths. `content` comes along
 * for those that were read by an older version of the readers.
 */
export async function readFacts(
  { query }: Database,
  id: string,
  { after, most }: { after: string; most: number }
): Promise<(FileIn & { content: string | null })[]> {
  const rows = await query<
    Omit<FileIn, "facts"> & { facts: Facts | null; content: string | null }
  >(
    `SELECT path, hash, lines, octet_length(content) AS size,
            CASE WHEN facts->>'v' = $4 THEN facts END AS facts,
            CASE WHEN facts->>'v' = $4 THEN NULL ELSE content END AS content
     FROM ${FILES} WHERE codebase = $1 AND path COLLATE "C" > $2 ORDER BY path COLLATE "C" LIMIT $3`,
    [id, after, most, String(VERSION)]
  )
  return rows.map(({ facts, ...row }) => ({
    ...row,
    facts: { ...NO_FACTS, ...facts },
  }))
}

/** Some lines of a file, and what is known about all of it. Null: there is no such file. */
export async function readFile(
  { query }: Database,
  owner: string,
  { id, path }: { id: string; path: string }
): Promise<{ content: string; lines: number; facts: Facts } | null> {
  const [found] = await query<{
    content: string
    lines: number
    facts: Facts | null
  }>(
    `SELECT f.content, f.lines, f.facts FROM ${FILES} f JOIN ${CODEBASES} c ON c.id = f.codebase
     WHERE f.codebase = $1 AND c.owner = $2 AND f.path = $3`,
    [id, owner, path]
  )
  return found ? { ...found, facts: { ...NO_FACTS, ...found.facts } } : null
}

export type Whole = { path: string; content: string; facts: Facts }

/** Several files with all that is in them. Of a very long one, only the first `most` characters. */
export async function readFiles(
  { query }: Database,
  id: string,
  paths: string[],
  most: number
): Promise<Whole[]> {
  const rows = await query<{
    path: string
    content: string
    facts: Facts | null
  }>(
    `SELECT path, left(content, $3) AS content, facts FROM ${FILES} WHERE codebase = $1 AND path = ANY($2::text[])`,
    [id, paths, most]
  )
  const at = new Map(paths.map((path, index) => [path, index]))
  return rows
    .map(({ path, content, facts }) => ({
      path,
      content,
      facts: { ...NO_FACTS, ...facts },
    }))
    .sort((a, b) => at.get(a.path)! - at.get(b.path)!)
}

export type Hit = {
  path: string
  lines: number
  /** The words that something in it is called, and those that are only somewhere in it. */
  named: string[]
  said: string[]
}

/** The files with any of these words in them. */
export const findFiles = ({ query }: Database, id: string, words: string[]) =>
  query<Hit>(
    `SELECT path, lines,
       ARRAY(SELECT word FROM unnest($2::text[]) AS word WHERE names @@ quote_literal(word)::tsquery) AS named,
       ARRAY(SELECT word FROM unnest($2::text[]) AS word WHERE words @@ quote_literal(word)::tsquery) AS said
     FROM ${FILES}
     WHERE codebase = $1 AND hash <> '' AND (names || words) @@ (SELECT string_agg(quote_literal(word), ' | ')::tsquery FROM unnest($2::text[]) AS word)`,
    [id, words]
  )

/* What an AI said */

export const saveNote = (
  { query }: Database,
  id: string,
  { target, level, madeOf, by, body }: Note
) =>
  query(
    `INSERT INTO ${NOTES} (codebase, target, level, made_of, answered_by, body)
     SELECT id, $2, $3, $4, $5, $6::jsonb FROM ${CODEBASES} WHERE id = $1
     ON CONFLICT (codebase, target, level) DO UPDATE SET
       made_of = excluded.made_of, answered_by = excluded.answered_by, body = excluded.body, created_at = now()`,
    [id, target, level, madeOf, by, json(body)]
  )

export async function readNoteOf(
  { query }: Database,
  id: string,
  target: string,
  level: Level
): Promise<Note | null> {
  const [found] = await query<{ note: NoteRow }>(
    `SELECT ${NOTE} AS note FROM ${NOTES} WHERE codebase = $1 AND target = $2 AND level = $3`,
    [id, target, level]
  )
  return found ? (readNote(found.note)[0] ?? null) : null
}

/** Takes out notes about what isn't there any more. */
export const dropNotes = ({ query }: Database, id: string, targets: string[]) =>
  query(
    `DELETE FROM ${NOTES} WHERE codebase = $1 AND target = ANY($2::text[])`,
    [id, targets]
  )

export const noteTargets = async ({ query }: Database, id: string) =>
  (
    await query<{ target: string }>(
      `SELECT DISTINCT target FROM ${NOTES} WHERE codebase = $1`,
      [id]
    )
  ).map(({ target }) => target)

/** The last things that were said, oldest first. */
export const readTalk = async ({ query }: Database, id: string, most: number) =>
  (
    await query<TalkMessage>(
      `SELECT id::int AS id, who, content, answered_by AS by FROM ${TALK}
       WHERE codebase = $1 ORDER BY id DESC LIMIT $2`,
      [id, most]
    )
  ).reverse()

/** Keeps a question and its answer. */
export async function keepTalk(
  { query }: Database,
  id: string,
  {
    question,
    answer,
    by,
  }: { question: string; answer: string; by: string | null }
) {
  await query(
    `INSERT INTO ${TALK} (codebase, who, content, answered_by)
     SELECT c.id, t.who, t.content, t.by FROM ${CODEBASES} c,
       (VALUES (1, 'you', $2::text, NULL::text), (2, 'pika', $3::text, $4::text)) AS t (place, who, content, by)
     WHERE c.id = $1 ORDER BY t.place`,
    [id, question, answer, by]
  )
  await query(
    `DELETE FROM ${TALK} WHERE codebase = $1 AND id <= (
       SELECT id FROM ${TALK} WHERE codebase = $1 ORDER BY id DESC OFFSET ${TALK_KEPT} LIMIT 1)`,
    [id]
  )
}

export const dropTalk = ({ query }: Database, id: string) =>
  query(`DELETE FROM ${TALK} WHERE codebase = $1`, [id])
