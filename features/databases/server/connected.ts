import "server-only"
import { readDetails } from "@/features/credentials/credential-types"
import { LearningError } from "@/features/learning/server/errors"
import prisma from "@/lib/db"
import { decrypt } from "@/lib/encryption"

/**
 * The Postgres databases someone has connected with their own URL, under Credentials. Files and Life Quests keep what
 * belongs to the person in one of these, and not in the database of the app.
 */

export type Connected = {
  id: string
  name: string
  /** Where it is, without the password. The same address is the same database, whichever credential it is saved in. */
  address: string
}

/** Where something is kept: the credential it was saved with, and the address at that time. */
export type Place = { credentialId: string; database: string }

export type Saved = Connected & { value: string }

/** The one saved last first. */
export async function savedDatabases(userId: string): Promise<Saved[]> {
  const credentials = await prisma.credential.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    select: { id: true, name: true, type: true, details: true, value: true },
  })
  // Picked out here and not by the database, which doesn't know this kind of credential until it is updated.
  return credentials
    .filter(({ type }) => type === "VECTOR_DB")
    .map(({ id, name, details, value }) => ({
      id,
      name,
      address: readDetails(details).hint ?? "",
      value,
    }))
}

export const connectedDatabases = async (
  userId: string
): Promise<Connected[]> =>
  (await savedDatabases(userId)).map(({ id, name, address }) => ({
    id,
    name,
    address,
  }))

/** The database something is in: the one it was saved to, or another credential for the same one. */
export const databaseOf = <T extends Connected>(
  { credentialId, database }: Place,
  connected: T[]
): T | undefined =>
  connected.find(
    ({ id, address }) => id === credentialId && address === database
  ) ?? connected.find(({ address }) => address === database)

/** Whether there is a database for something that has one place for all of it, and if not, what is missing. */
export type Home =
  /** Nothing is connected yet. */
  | { kind: "none" }
  /** There are several, and none was chosen. */
  | { kind: "choose" }
  /** The one it is in is not connected any more. */
  | { kind: "lost"; address: string }
  | { kind: "ready"; database: Connected }

/** The database that `kept` names. Without one, the only one there is. */
export function homeIn(
  kept: Partial<Place> | null,
  databases: Saved[]
): { found: Saved | undefined; home: Home } {
  const found = kept?.database
    ? databaseOf(
        { credentialId: kept.credentialId ?? "", database: kept.database },
        databases
      )
    : databases.length === 1
      ? databases[0]
      : undefined
  if (found) {
    const { id, name, address } = found
    return { found, home: { kind: "ready", database: { id, name, address } } }
  }
  return {
    found,
    home: kept?.database
      ? { kind: "lost", address: kept.database }
      : { kind: databases.length ? "choose" : "none" },
  }
}

export type Opened = { url: string; address: string; id: string }

/** The connection URL of a saved database. It never leaves the server. */
export const openable = ({ id, address, value }: Saved): Opened => {
  try {
    return { id, address, url: decrypt(value) }
  } catch {
    throw new LearningError(
      "The saved connection URL could not be read. Open it under Credentials and paste it again."
    )
  }
}
