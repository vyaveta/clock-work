import "server-only"
import {
  readDetails,
  type CredentialDetails,
} from "@/features/credentials/credential-types"
import prisma from "@/lib/db"
import { decrypt } from "@/lib/encryption"
import type { CredentialType } from "@/lib/generated/prisma/enums"
import { fail } from "../lib/chain"
import { serviceFor, type Job, type ServiceId } from "../services"

export type Key = {
  /** The saved credential's id. */
  id: string
  value: string
  details: CredentialDetails
}

/**
 * The person's own saved key for a service: the one picked, else the newest. Pika never uses the app's own keys, so
 * nobody can use up what everyone shares.
 */
export async function keyOf(
  userId: string,
  job: Job,
  service: ServiceId,
  credentialId: string | null
): Promise<Key> {
  const info = serviceFor(job, service)
  if (!info?.credential) throw fail("refused", "That service takes no key.")
  const type: CredentialType = info.credential
  const saved = await prisma.credential
    .findFirst({
      where: { userId, type, ...(credentialId ? { id: credentialId } : {}) },
      orderBy: { updatedAt: "desc" },
      select: { id: true, value: true, details: true },
    })
    .catch((error: unknown) => {
      // A kind of credential the database doesn't know yet: nobody can have saved one.
      console.error("Reading a Pika key failed", (error as Error)?.name)
      return null
    })
  if (!saved)
    throw fail(
      "key",
      `There is no saved ${info.name} key. Add one under Credentials.`
    )
  try {
    return {
      id: saved.id,
      value: decrypt(saved.value),
      details: readDetails(saved.details),
    }
  } catch {
    throw fail(
      "key",
      `The saved ${info.name} key could not be read. Open it under Credentials and paste it again.`
    )
  }
}
