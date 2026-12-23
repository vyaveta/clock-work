import "server-only"
import { getMongoDatabase } from "@/lib/mongodb"
import type { FileSummary, LearningFile } from "../types"

/**
 * What the app itself remembers of the files, in MongoDB beside the learning plans: their names, how long they are
 * and where their text is. The text is only in the person's own database. Every read and write names the owner.
 */

type FileDoc = Omit<LearningFile, "id"> & { _id: string; userId: string }

let index: Promise<unknown> | undefined

async function collection() {
  const files = (await getMongoDatabase()).collection<FileDoc>("learning_files")
  index ??= files.createIndex({ userId: 1, addedAt: -1 }).catch((error) => {
    index = undefined
    console.error(
      "Could not index the files",
      error instanceof Error ? error.name : "Error"
    )
  })
  await index
  return files
}

/** A stored file without its owner, which never leaves the server. */
function toFile({ _id, ...doc }: FileDoc): LearningFile {
  const file: LearningFile & { userId?: string } = { id: _id, ...doc }
  delete file.userId
  return file
}

export async function findFile(
  userId: string,
  id: string
): Promise<LearningFile | null> {
  const found = await (await collection()).findOne({ _id: id, userId })
  return found && toFile(found)
}

/** The newest first. */
export async function listFiles(userId: string): Promise<LearningFile[]> {
  const found = await (await collection())
    .find({ userId })
    .sort({ addedAt: -1 })
    .limit(1000)
    .toArray()
  return found.map(toFile)
}

/** A list doesn't show the headings. */
export function withoutSections(file: LearningFile): FileSummary {
  const summary: FileSummary & { sections?: unknown } = { ...file }
  delete summary.sections
  return summary
}

export async function insertFile(
  userId: string,
  { id, ...file }: LearningFile
) {
  await (await collection()).insertOne({ _id: id, userId, ...file })
}

export async function updateFile(
  userId: string,
  id: string,
  change: Partial<Omit<LearningFile, "id">>
) {
  await (await collection()).updateOne({ _id: id, userId }, { $set: change })
}

export async function deleteFiles(userId: string, ids: string[]) {
  if (ids.length)
    await (await collection()).deleteMany({ _id: { $in: ids }, userId })
}

/** How many files each of these accounts has, for the admin panel. */
export async function countFilesOf(
  userIds: string[]
): Promise<Map<string, number>> {
  const counts = await (
    await collection()
  )
    .aggregate<{
      _id: string
      count: number
    }>([
      { $match: { userId: { $in: userIds } } },
      { $group: { _id: "$userId", count: { $sum: 1 } } },
    ])
    .toArray()
  return new Map(counts.map(({ _id, count }) => [_id, count]))
}
