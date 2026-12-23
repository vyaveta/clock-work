import "server-only"
import { TRPCError } from "@trpc/server"
import { isMissingTable } from "@/lib/missing-table"
import type { FileNumbers, OwnFileNumbers } from "../limits"
import {
  clearOwnFileNumbers,
  countOwnFileNumbers,
  loadFileNumbers,
  ownFileNumbersOf,
  storeFileNumbers,
  storeOwnFileNumbers,
} from "./limits"
import { countFilesOf } from "./store"

/** What the admin panel shows and changes about files. Only numbers: never a file's name, or anything in it. */

const COUNT_WITHIN_MS = 4_000

/** The files are listed in another database than the rest of the panel, which has to open without it as well. */
const counted = (userIds: string[]) =>
  Promise.race([
    countFilesOf(userIds),
    new Promise<null>((resolve) => setTimeout(resolve, COUNT_WITHIN_MS, null)),
  ]).catch((error: unknown) => {
    console.error(
      "Could not count the files",
      error instanceof Error ? error.name : "Error"
    )
    return null
  })

export async function fileNumbersForAdmin(userIds: string[]) {
  const [everyone, customAccounts, own, counts] = await Promise.all([
    loadFileNumbers(),
    countOwnFileNumbers(),
    ownFileNumbersOf(userIds),
    counted(userIds),
  ])
  return {
    everyone,
    /** How many accounts have numbers of their own. */
    customAccounts,
    of: (userId: string) => ({
      own: own.get(userId) ?? null,
      /** Null when they couldn't be counted. */
      count: counts && (counts.get(userId) ?? 0),
    }),
  }
}

async function saving<T>(work: Promise<T>): Promise<T> {
  try {
    return await work
  } catch (error) {
    if (isMissingTable(error))
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message:
          "File limits can't be saved until the app's database is updated. Run: npx prisma migrate deploy",
      })
    throw error
  }
}

/** Sets the numbers for everyone. `replaceCustom`: also for the accounts that have their own. */
export const setFileNumbers = (numbers: FileNumbers, replaceCustom: boolean) =>
  saving(
    storeFileNumbers(numbers).then(() =>
      replaceCustom ? clearOwnFileNumbers() : 0
    )
  )

export const setOwnFileNumbers = (userId: string, own: OwnFileNumbers) =>
  saving(storeOwnFileNumbers(userId, own))
