/**
 * How many files someone may keep to talk to Pika about, and how many pages each may have. An admin sets the numbers
 * for everyone and can give one account its own (see documentation/FILE_CHATS.md). Plain functions, so the server, the
 * admin panel and the page where files are added all read them the same way.
 */
import {
  formatCount,
  resolveAllowance,
  type Allowance,
} from "@/features/executions/limits"

/** As they are saved: -1 is "no limit". */
export type FileNumbers = { files: number; pages: number }
/** Null: the same as everyone. */
export type OwnFileNumbers = { files: number | null; pages: number | null }

export type FileLimits = { files: Allowance; pages: Allowance; admin: boolean }

/** Until an admin changes them. */
export const DEFAULT_FILE_NUMBERS: FileNumbers = { files: 10, pages: 50 }
/** What an admin can set, other than no limit. No files at all switches them off; every file has at least one page. */
export const FILE_NUMBER_RANGES = {
  files: { least: 0, most: 1000 },
  pages: { least: 1, most: 10_000 },
}

export const fileLimitsFor = (
  role: "USER" | "ADMIN",
  own: OwnFileNumbers | null,
  everyone: FileNumbers
): FileLimits =>
  role === "ADMIN"
    ? { files: null, pages: null, admin: true }
    : {
        files: resolveAllowance(own?.files, everyone.files),
        pages: resolveAllowance(own?.pages, everyone.pages),
        admin: false,
      }

/** The most text that counts as one page: about twice a full one, so only something that is no real page is over it. */
const PAGE_CHARACTERS = 10_000

export const countedPages = (pages: number, characters: number) =>
  Math.max(pages, Math.ceil(characters / PAGE_CHARACTERS))

const plural = (count: number, word: string) =>
  `${formatCount(count)} ${word}${count === 1 ? "" : "s"}`

/** Why another file can't be added. Null: it can. */
export function filesProblem(
  used: number,
  { files }: Pick<FileLimits, "files">
): string | null {
  if (files === null || used < files) return null
  if (files === 0) return "Adding files is switched off for this account."
  // More than one when an admin has lowered the number since.
  const over = used - files + 1
  return `You have ${plural(used, "file")}, and ${formatCount(files)} is the most you can keep. Remove ${over === 1 ? "one" : formatCount(over)} to add another.`
}

/** The answer to "How many files can I add?" */
export function roomLeftText(
  used: number,
  { files, pages }: Pick<FileLimits, "files" | "pages">
): string {
  if (files === 0)
    return `An admin switched off adding files for your account.${used ? ` You can still ask me about the ${used === 1 ? "one" : formatCount(used)} you have.` : ""}`
  const length =
    pages === null
      ? "Each can be as long as you like."
      : `Each can have up to ${plural(pages, "page")}.`
  if (files === null)
    return `You have ${plural(used, "file")}, and you can add as many as you like. ${length}`
  return `${
    filesProblem(used, { files }) ??
    `You have ${used ? formatCount(used) : "none"} of ${plural(files, "file")}, so there is room for ${formatCount(files - used)} more.`
  } ${length}`
}

/** Why a file of this length can't be added. Null: it can. */
export function pagesProblem(
  pages: number,
  { pages: most }: Pick<FileLimits, "pages">
): string | null {
  if (most === null || pages <= most) return null
  return `This file has ${plural(pages, "page")}, and ${formatCount(most)} is the most for one file. Split it, and add the part you need.`
}
