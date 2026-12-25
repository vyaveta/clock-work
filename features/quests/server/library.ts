import "server-only"
import {
  PostgresError,
  type Database,
} from "@/features/databases/server/postgres"
import { readOffer, readQuest } from "../lib/saved"
import { addDays } from "../lib/days"
import { LIMITS } from "../options"
import type {
  Board,
  DayTotal,
  Deed,
  Offer,
  Quest,
  TalkMessage,
  Totals,
} from "../types"

/**
 * What is kept in the person's own database: their quests, what they did, what Pika should know about them, and their
 * talk with Pika. The tables are in the schema "clock_work", beside those of their files, so nothing else in the
 * database is touched. `owner` is the account: two people can share a database without seeing each other's quests.
 *
 * Every function takes an open connection, and asks as much as it can at once: the database can be far away. See
 * documentation/LIFE_QUESTS.md for the tables.
 */

const QUESTS = "clock_work.quests"
const DEEDS = "clock_work.quest_deeds"
const PEOPLE = "clock_work.quest_people"
const TALK = "clock_work.quest_talk"

/** Days with something done that are read for the days in a row and the chart. */
const DAYS_BACK = 400
const RECENT = 40
/** Messages of the talk that are kept. */
const TALK_KEPT = 300

/** Makes the tables. */
export const prepare = ({ query, together }: Database) =>
  together(async () => {
    // Two pages can be opened at once.
    await query(`SELECT pg_advisory_xact_lock(hashtext('clock_work'))`)
    await query(`CREATE SCHEMA IF NOT EXISTS clock_work`)
    await query(
      `CREATE TABLE IF NOT EXISTS ${QUESTS} (
         id text PRIMARY KEY,
         owner text NOT NULL,
         place bigint GENERATED ALWAYS AS IDENTITY,
         version integer NOT NULL DEFAULT 1,
         data jsonb NOT NULL,
         updated_at timestamptz NOT NULL DEFAULT now()
       )`
    )
    await query(
      `CREATE INDEX IF NOT EXISTS quests_owner ON ${QUESTS} (owner, place)`
    )
    await query(
      `CREATE TABLE IF NOT EXISTS ${DEEDS} (
         owner text NOT NULL,
         quest text NOT NULL,
         item text NOT NULL,
         kind text NOT NULL,
         title text NOT NULL,
         area text NOT NULL,
         xp integer NOT NULL,
         day date NOT NULL,
         done_at timestamptz NOT NULL DEFAULT now(),
         PRIMARY KEY (owner, quest, item)
       )`
    )
    await query(
      `CREATE INDEX IF NOT EXISTS quest_deeds_day ON ${DEEDS} (owner, day)`
    )
    await query(
      `CREATE TABLE IF NOT EXISTS ${PEOPLE} (
         owner text PRIMARY KEY,
         about text NOT NULL
       )`
    )
    await query(
      `CREATE TABLE IF NOT EXISTS ${TALK} (
         id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
         owner text NOT NULL,
         who text NOT NULL CHECK (who IN ('you', 'pika')),
         content text NOT NULL,
         extra jsonb,
         created_at timestamptz NOT NULL DEFAULT now()
       )`
    )
    await query(
      `CREATE INDEX IF NOT EXISTS quest_talk_owner ON ${TALK} (owner, id)`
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

type Tally = { kind: Deed["kind"]; area: string; count: number; xp: number }

function totalsOf(tallies: Tally[]): Totals {
  const totals: Totals = { xp: 0, deeds: 0, quests: 0, areas: {} }
  for (const { kind, area, count, xp } of tallies) {
    totals.xp += xp
    if (kind === "quest") totals.quests += count
    else {
      totals.deeds += count
      const id = area as keyof Totals["areas"]
      totals.areas[id] = (totals.areas[id] ?? 0) + count
    }
  }
  return totals
}

/** Everything the page shows. */
export async function readBoard(
  { query }: Database,
  owner: string,
  today: string
): Promise<Board> {
  const [found] = await query<{
    quests: unknown[]
    days: DayTotal[]
    tallies: Tally[]
    recent: Deed[]
    about: string | null
  }>(
    `SELECT
       (SELECT coalesce(json_agg(data ORDER BY place), '[]') FROM ${QUESTS} WHERE owner = $1) AS quests,
       (SELECT coalesce(json_agg(d ORDER BY d.day), '[]') FROM (
          SELECT to_char(day, 'YYYY-MM-DD') AS day, sum(xp)::int AS xp,
                 (count(*) FILTER (WHERE kind <> 'quest'))::int AS deeds
          FROM ${DEEDS} WHERE owner = $1 AND day >= $2::date GROUP BY day) d) AS days,
       (SELECT coalesce(json_agg(t), '[]') FROM (
          SELECT kind, area, count(*)::int AS count, sum(xp)::int AS xp
          FROM ${DEEDS} WHERE owner = $1 GROUP BY kind, area) t) AS tallies,
       (SELECT coalesce(json_agg(r), '[]') FROM (
          SELECT quest, item, kind, title, area, xp, to_char(day, 'YYYY-MM-DD') AS day
          FROM ${DEEDS} WHERE owner = $1 ORDER BY done_at DESC, kind LIMIT ${RECENT}) r) AS recent,
       (SELECT about FROM ${PEOPLE} WHERE owner = $1) AS about`,
    [owner, addDays(today, -DAYS_BACK)]
  )
  return {
    quests: found.quests.flatMap((data) => readQuest(data) ?? []),
    days: found.days,
    totals: totalsOf(found.tallies),
    recent: found.recent,
    about: found.about ?? "",
  }
}

/** Adds quests. False when there would be too many. */
export async function insertQuests(
  { query }: Database,
  owner: string,
  quests: Quest[]
): Promise<boolean> {
  const added = await query(
    `INSERT INTO ${QUESTS} (id, owner, data)
     SELECT q.data->>'id', $1, q.data
     FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS q(data, n)
     WHERE (SELECT count(*) FROM ${QUESTS} WHERE owner = $1) + $3::int <= $4::int
     ORDER BY q.n
     RETURNING id`,
    [owner, JSON.stringify(quests), quests.length, LIMITS.quests]
  )
  return added.length === quests.length
}

export async function findQuest(
  { query }: Database,
  owner: string,
  id: string
): Promise<{ quest: Quest; version: number } | null> {
  const [found] = await query<{ data: unknown; version: number }>(
    `SELECT data, version FROM ${QUESTS} WHERE id = $1 AND owner = $2`,
    [id, owner]
  )
  const quest = found && readQuest(found.data)
  return quest ? { quest, version: found.version } : null
}

/** Saves a changed quest with what came of it, all or nothing. False when someone else changed it in the meantime. */
export async function saveQuest(
  { query }: Database,
  owner: string,
  quest: Quest,
  version: number,
  { earned, taken }: { earned: Deed[]; taken: string[] }
): Promise<boolean> {
  const [{ saved }] = await query<{ saved: number }>(
    `WITH saved AS (
       UPDATE ${QUESTS} SET data = $3::jsonb, version = version + 1, updated_at = now()
       WHERE id = $1 AND owner = $2 AND version = $4 RETURNING id
     ), gone AS (
       DELETE FROM ${DEEDS}
       WHERE owner = $2 AND quest = $1 AND item = ANY($5::text[]) AND EXISTS (SELECT 1 FROM saved)
     ), added AS (
       INSERT INTO ${DEEDS} (owner, quest, item, kind, title, area, xp, day)
       SELECT $2, $1, d.item, d.kind, d.title, d.area, d.xp, d.day::date
       FROM jsonb_to_recordset($6::jsonb)
         AS d(item text, kind text, title text, area text, xp integer, day text)
       WHERE EXISTS (SELECT 1 FROM saved)
       ON CONFLICT (owner, quest, item) DO NOTHING
     )
     SELECT count(*)::int AS saved FROM saved`,
    [
      quest.id,
      owner,
      JSON.stringify(quest),
      version,
      taken,
      JSON.stringify(earned),
    ]
  )
  return saved > 0
}

/** Takes a quest out, and gives back what it was. What was earned with it stays. */
export async function dropQuest(
  { query }: Database,
  owner: string,
  id: string
): Promise<Quest | null> {
  const [found] = await query<{ data: unknown }>(
    `DELETE FROM ${QUESTS} WHERE id = $1 AND owner = $2 RETURNING data`,
    [id, owner]
  )
  return found ? readQuest(found.data) : null
}

export const saveAbout = ({ query }: Database, owner: string, about: string) =>
  query(
    `INSERT INTO ${PEOPLE} (owner, about) VALUES ($1, $2)
     ON CONFLICT (owner) DO UPDATE SET about = EXCLUDED.about`,
    [owner, about]
  )

type Extra = { by?: string; offer?: Offer; care?: boolean }

/** The end of the talk with Pika, oldest first. */
export async function readTalk(
  { query }: Database,
  owner: string,
  most: number
): Promise<TalkMessage[]> {
  const rows = await query<{
    id: string
    who: TalkMessage["who"]
    content: string
    extra: Extra | null
  }>(
    `SELECT id, who, content, extra FROM ${TALK} WHERE owner = $1 ORDER BY id DESC LIMIT $2`,
    [owner, most]
  )
  return rows.reverse().map(({ id, who, content, extra }) => {
    const offer = extra?.offer && readOffer(extra.offer)
    return {
      id: Number(id),
      who,
      text: content,
      ...(typeof extra?.by === "string" ? { by: extra.by } : {}),
      ...(offer ? { offer } : {}),
      ...(extra?.care === true ? { care: true } : {}),
    }
  })
}

/** Keeps what someone said and what Pika answered, and gives both their numbers. */
export async function keepTalk(
  { query }: Database,
  owner: string,
  said: string,
  answer: { text: string } & Extra
): Promise<[number, number]> {
  const { text, ...extra } = answer
  const rows = await query<{ id: string }>(
    `INSERT INTO ${TALK} (owner, who, content, extra)
     VALUES ($1, 'you', $2, NULL), ($1, 'pika', $3, $4::jsonb) RETURNING id`,
    [owner, said, text, JSON.stringify(extra)]
  )
  const [first, second] = rows.map(({ id }) => Number(id)).sort((a, b) => a - b)
  await query(
    `DELETE FROM ${TALK} WHERE owner = $1 AND id < (
       SELECT min(id) FROM (SELECT id FROM ${TALK} WHERE owner = $1 ORDER BY id DESC LIMIT ${TALK_KEPT}) recent)`,
    [owner]
  )
  return [first, second]
}

/** Remembers which of Pika's suggestions were taken, so they aren't offered twice. */
export const markTaken = (
  { query }: Database,
  owner: string,
  message: number,
  taken: string[]
) =>
  query(
    `UPDATE ${TALK} SET extra = jsonb_set(extra, '{offer,taken}', coalesce(extra#>'{offer,taken}', '[]') || $3::jsonb)
     WHERE owner = $1 AND id = $2 AND extra ? 'offer'`,
    [owner, message, JSON.stringify(taken)]
  )

export const dropTalk = ({ query }: Database, owner: string) =>
  query(`DELETE FROM ${TALK} WHERE owner = $1`, [owner])

/** How many quests an account has here, for the credential's page. */
export async function countQuests({ query }: Database, owner: string) {
  const [{ count }] = await query<{ count: number }>(
    `SELECT count(*)::int AS count FROM ${QUESTS} WHERE owner = $1`,
    [owner]
  )
  return count
}

type Everything = {
  quests: unknown[]
  deeds: unknown[]
  about: string | null
  talk: unknown[]
}

/** All that an account has here, to move it to another database. */
export async function takeAll(
  { query }: Database,
  owner: string
): Promise<Everything> {
  const [found] = await query<Everything>(
    `SELECT
       (SELECT coalesce(json_agg(data ORDER BY place), '[]') FROM ${QUESTS} WHERE owner = $1) AS quests,
       (SELECT coalesce(json_agg(d), '[]') FROM (
          SELECT quest, item, kind, title, area, xp, day, done_at FROM ${DEEDS} WHERE owner = $1) d) AS deeds,
       (SELECT about FROM ${PEOPLE} WHERE owner = $1) AS about,
       (SELECT coalesce(json_agg(t ORDER BY t.id), '[]') FROM (
          SELECT id, who, content, extra, created_at FROM ${TALK} WHERE owner = $1) t) AS talk`,
    [owner]
  )
  return found
}

/** Puts it into this one. What is here already stays as it is. */
export const putAll = (
  { query, together }: Database,
  owner: string,
  { quests, deeds, about, talk }: Everything
) =>
  together(async () => {
    await query(
      `INSERT INTO ${QUESTS} (id, owner, data)
       SELECT q.data->>'id', $1, q.data FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS q(data, n)
       ORDER BY q.n ON CONFLICT (id) DO NOTHING`,
      [owner, JSON.stringify(quests)]
    )
    await query(
      `INSERT INTO ${DEEDS} (owner, quest, item, kind, title, area, xp, day, done_at)
       SELECT $1, d.* FROM jsonb_to_recordset($2::jsonb)
         AS d(quest text, item text, kind text, title text, area text, xp integer, day date, done_at timestamptz)
       ON CONFLICT (owner, quest, item) DO NOTHING`,
      [owner, JSON.stringify(deeds)]
    )
    if (about)
      await query(
        `INSERT INTO ${PEOPLE} (owner, about) VALUES ($1, $2) ON CONFLICT (owner) DO NOTHING`,
        [owner, about]
      )
    // Only into an empty talk: two of them can't be told apart afterwards.
    await query(
      `INSERT INTO ${TALK} (owner, who, content, extra, created_at)
       SELECT $1, t.who, t.content, t.extra, t.created_at
       FROM jsonb_to_recordset($2::jsonb)
         AS t(id bigint, who text, content text, extra jsonb, created_at timestamptz)
       WHERE NOT EXISTS (SELECT 1 FROM ${TALK} WHERE owner = $1)
       ORDER BY t.id`,
      [owner, JSON.stringify(talk)]
    )
  })

/** Takes everything of an account out of this database. */
export const dropAll = ({ query, together }: Database, owner: string) =>
  together(async () => {
    for (const table of [QUESTS, DEEDS, PEOPLE, TALK])
      await query(`DELETE FROM ${table} WHERE owner = $1`, [owner])
  })
