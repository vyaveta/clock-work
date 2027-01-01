import "server-only"
import { readdir, readFile } from "node:fs/promises"
import path from "node:path"
import { cache } from "react"
import { addressOf, GROUPS, VISUAL } from "../lib/groups"
import { parseMarkdown, textOf, type Block } from "../lib/markdown"

/**
 * The files in documentation/, and the README, for the admins' Documentation page. They are read from disk, so
 * next.config.ts puts them on the deployed server (outputFileTracingIncludes).
 */

const FOLDER = path.join(process.cwd(), "documentation")

/** The name of every file there is. Nothing else is ever opened: an address can't lead out of the folder. */
const names = cache(async () => [
  ...(await readdir(FOLDER))
    .filter((file) => file.endsWith(".md"))
    .map((file) => file.slice(0, -3)),
  "README",
])

const read = (name: string) =>
  readFile(
    name === "README"
      ? path.join(process.cwd(), "README.md")
      : path.join(FOLDER, `${name}.md`),
    "utf8"
  )

const WORDS_A_MINUTE = 220

function summed(name: string, source: string) {
  const blocks = parseMarkdown(source)
  const title = blocks.find(
    (block) => block.type === "heading" && block.level === 1
  )
  const first = blocks.find((block) => block.type === "paragraph")
  return {
    name,
    href: addressOf(name),
    title:
      title?.type === "heading"
        ? textOf(title.inline)
        : name.replaceAll("_", " "),
    about: first?.type === "paragraph" ? textOf(first.inline) : "",
    minutes: Math.max(
      1,
      Math.round(source.split(/\s+/).length / WORDS_A_MINUTE)
    ),
    hasVisual: VISUAL.includes(name),
    /** For the search: what its parts are called. */
    parts: blocks.flatMap((block) =>
      block.type === "heading" && block.level > 1 ? [textOf(block.inline)] : []
    ),
    blocks,
  }
}
export type DocSummary = Omit<ReturnType<typeof summed>, "blocks">
export type Shelf = { title: string; docs: DocSummary[] }

export async function allDocs(): Promise<Shelf[]> {
  const docs = new Map(
    await Promise.all(
      (await names()).map(async (name) => {
        const { blocks: _blocks, ...summary } = summed(name, await read(name))
        void _blocks
        return [name, summary] as const
      })
    )
  )
  const shelves = GROUPS.map(({ title, docs: listed }) => ({
    title,
    docs: listed.flatMap((name) => {
      const doc = docs.get(name)
      docs.delete(name)
      return doc ? [doc] : []
    }),
  }))
  return [...shelves, { title: "More", docs: [...docs.values()] }].filter(
    ({ docs }) => docs.length
  )
}

export async function docAt(
  address: string
): Promise<(DocSummary & { blocks: Block[] }) | null> {
  const name = (await names()).find(
    (one) => addressOf(one) === `/admin/documentation/${address}`
  )
  return name ? summed(name, await read(name)) : null
}
