import "server-only"
import prisma from "@/lib/db"
import { isMissingTable } from "@/lib/missing-table"
import {
  DEFAULT_FILE_NUMBERS,
  fileLimitsFor,
  type FileLimits,
  type FileNumbers,
  type OwnFileNumbers,
} from "../limits"

/** The numbers for files, in the app's own database. Until its tables are there, everyone has the usual ones. */

/** The one row with the numbers for everyone. */
const EVERYONE = 1

/** `otherwise` stands in for a table that isn't there yet. */
async function orElse<T>(work: Promise<T>, otherwise: T): Promise<T> {
  try {
    return await work
  } catch (error) {
    if (isMissingTable(error)) return otherwise
    throw error
  }
}

export const loadFileNumbers = async (): Promise<FileNumbers> =>
  (await orElse(
    prisma.fileLimits.findUnique({
      where: { id: EVERYONE },
      select: { files: true, pages: true },
    }),
    null
  )) ?? DEFAULT_FILE_NUMBERS

export async function fileLimitsOf(userId: string): Promise<FileLimits> {
  const [user, own, everyone] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { role: true } }),
    orElse(
      prisma.userFileLimits.findUnique({
        where: { userId },
        select: { files: true, pages: true },
      }),
      null
    ),
    loadFileNumbers(),
  ])
  return fileLimitsFor(user?.role ?? "USER", own, everyone)
}

/** Sets the numbers for everyone. */
export const storeFileNumbers = (numbers: FileNumbers) =>
  prisma.fileLimits.upsert({
    where: { id: EVERYONE },
    create: { id: EVERYONE, ...numbers },
    update: numbers,
  })

/** Gives one account its own numbers. Without any, it follows everyone's. */
export async function storeOwnFileNumbers(userId: string, own: OwnFileNumbers) {
  if (own.files === null && own.pages === null)
    await prisma.userFileLimits.deleteMany({ where: { userId } })
  else
    await prisma.userFileLimits.upsert({
      where: { userId },
      create: { userId, ...own },
      update: own,
    })
}

/** Takes every account's own numbers away. Returns how many had some. */
export const clearOwnFileNumbers = async () =>
  (await prisma.userFileLimits.deleteMany()).count

export const countOwnFileNumbers = () =>
  orElse(prisma.userFileLimits.count(), 0)

/** The own numbers of these accounts, for the admin panel. */
export async function ownFileNumbersOf(
  userIds: string[]
): Promise<Map<string, OwnFileNumbers>> {
  const rows = await orElse(
    prisma.userFileLimits.findMany({ where: { userId: { in: userIds } } }),
    []
  )
  return new Map(
    rows.map(({ userId, files, pages }) => [userId, { files, pages }])
  )
}
