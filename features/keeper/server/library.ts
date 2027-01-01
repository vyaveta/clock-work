import "server-only"
import {
  PostgresError,
  type Database,
} from "@/features/databases/server/postgres"
import { LIMITS } from "../options"
import type { LockedEntry, Locks, Vault } from "../types"

/**
 * What is kept in the person's own database: their vault's three locks, and the locked entries. None of it can be read
 * there, or here. `owner` is the account, as two people can share a database. The tables are in the schema
 * "clock_work", beside those of Files and Life Quests. Every function takes an open connection.
 */

const VAULTS = "clock_work.keeper_vaults"
const ENTRIES = "clock_work.keeper_entries"

const prepare = ({ query, together }: Database) =>
  together(async () => {
    // Two pages can be opened at once.
    await query(`SELECT pg_advisory_xact_lock(hashtext('clock_work'))`)
    await query(`CREATE SCHEMA IF NOT EXISTS clock_work`)
    await query(
      `CREATE TABLE IF NOT EXISTS ${VAULTS} (
         owner text PRIMARY KEY,
         vault text NOT NULL,
         locks jsonb NOT NULL,
         opened_hash text NOT NULL,
         created_at timestamptz NOT NULL DEFAULT now(),
         updated_at timestamptz NOT NULL DEFAULT now()
       )`
    )
    await query(
      `CREATE TABLE IF NOT EXISTS ${ENTRIES} (
         owner text NOT NULL,
         vault text NOT NULL,
         id text NOT NULL,
         version integer NOT NULL,
         iv text NOT NULL,
         data text NOT NULL,
         updated_at timestamptz NOT NULL DEFAULT now(),
         PRIMARY KEY (owner, id)
       )`
    )
  })

/** A table, or the whole schema, isn't there: the first time, or after the database was emptied from outside. */
const isMissing = (error: unknown) =>
  error instanceof PostgresError &&
  (error.code === "42P01" || error.code === "3F000")

/** Runs `work`, and makes the tables first where there are none. */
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

export async function readVault(
  { query }: Database,
  owner: string
): Promise<{ vault: Vault | null; entries: LockedEntry[] }> {
  const [found] = await query<{
    vault: string
    locks: Locks
    entries: LockedEntry[]
  }>(
    `SELECT v.vault, v.locks,
       (SELECT coalesce(json_agg(json_build_object(
                 'id', e.id, 'version', e.version, 'iv', e.iv, 'data', e.data)), '[]')
        FROM ${ENTRIES} e WHERE e.owner = v.owner AND e.vault = v.vault) AS entries
     FROM ${VAULTS} v WHERE v.owner = $1`,
    [owner]
  )
  return found
    ? { vault: { id: found.vault, locks: found.locks }, entries: found.entries }
    : { vault: null, entries: [] }
}

/** False when there is one already: it is never written over. */
export const insertVault = async (
  { query }: Database,
  owner: string,
  { id, locks }: Vault,
  openedHash: string
) =>
  (
    await query(
      `INSERT INTO ${VAULTS} (owner, vault, locks, opened_hash)
       VALUES ($1, $2, $3::jsonb, $4) ON CONFLICT (owner) DO NOTHING RETURNING vault`,
      [owner, id, JSON.stringify(locks), openedHash]
    )
  ).length > 0

/** Changes some of the locks. False without the proof that the vault was opened. */
export const changeLocks = async (
  { query }: Database,
  owner: string,
  vault: string,
  openedHash: string,
  locks: Partial<Locks>
) =>
  (
    await query(
      `UPDATE ${VAULTS} SET locks = locks || $4::jsonb, updated_at = now()
       WHERE owner = $1 AND vault = $2 AND opened_hash = $3 RETURNING vault`,
      [owner, vault, openedHash, JSON.stringify(locks)]
    )
  ).length > 0

export const removeVault = ({ query, together }: Database, owner: string) =>
  together(async () => {
    await query(`DELETE FROM ${ENTRIES} WHERE owner = $1`, [owner])
    await query(`DELETE FROM ${VAULTS} WHERE owner = $1`, [owner])
  })

export type Put = "saved" | "changed" | "full"

/**
 * Keeps an entry. Version 1 is a new one, and any other takes the place of the one right before it: when that isn't
 * there, it was changed somewhere else.
 */
export async function putEntry(
  { query }: Database,
  owner: string,
  vault: string,
  { id, version, iv, data }: LockedEntry
): Promise<Put> {
  if (version > 1) {
    const changed = await query(
      `UPDATE ${ENTRIES} SET version = $4, iv = $5, data = $6, updated_at = now()
       WHERE owner = $1 AND vault = $2 AND id = $3 AND version = $4 - 1 RETURNING id`,
      [owner, vault, id, version, iv, data]
    )
    return changed.length ? "saved" : "changed"
  }
  const [{ count, there }] = await query<{ count: number; there: boolean }>(
    `SELECT (SELECT count(*)::int FROM ${ENTRIES} WHERE owner = $1) AS count,
            EXISTS (SELECT 1 FROM ${VAULTS} WHERE owner = $1 AND vault = $2) AS there`,
    [owner, vault]
  )
  if (!there) return "changed"
  if (count >= LIMITS.entries) return "full"
  const added = await query(
    `INSERT INTO ${ENTRIES} (owner, vault, id, version, iv, data)
     VALUES ($1, $2, $3, 1, $4, $5) ON CONFLICT (owner, id) DO NOTHING RETURNING id`,
    [owner, vault, id, iv, data]
  )
  return added.length ? "saved" : "changed"
}

/** False when it was changed since it was last seen. One that is gone already is fine. */
export async function removeEntry(
  { query }: Database,
  owner: string,
  id: string,
  version: number
) {
  const [{ left }] = await query<{ left: boolean }>(
    `WITH gone AS (
       DELETE FROM ${ENTRIES} WHERE owner = $1 AND id = $2 AND version = $3 RETURNING id
     )
     SELECT EXISTS (SELECT 1 FROM ${ENTRIES} WHERE owner = $1 AND id = $2)
            AND NOT EXISTS (SELECT 1 FROM gone) AS left`,
    [owner, id, version]
  )
  return !left
}
