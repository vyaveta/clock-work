import "server-only"
import { readDetails } from "@/features/credentials/credential-types"
import prisma from "@/lib/db"
import { decrypt } from "@/lib/encryption"
import { EMBEDDERS, type EmbedderInfo, type EmbedderKey } from "./embed"

export type Embedder = EmbedderInfo & { key: EmbedderKey }

/** The services that can work out what a text is about on this person's own keys, in the order they are used. */
export async function embeddersOf(userId: string): Promise<Embedder[]> {
  const saved = await prisma.credential.findMany({
    where: {
      userId,
      type: { in: EMBEDDERS.map(({ credential }) => credential) },
    },
    orderBy: { updatedAt: "desc" },
    select: { type: true, value: true, details: true },
  })
  return EMBEDDERS.flatMap((info) => {
    const found = saved.find(({ type }) => type === info.credential)
    if (!found) return []
    try {
      const { accountId } = readDetails(found.details)
      return [{ ...info, key: { value: decrypt(found.value), accountId } }]
    } catch {
      // The key can't be read. Its own page says so.
      return []
    }
  })
}
