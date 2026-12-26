/**
 * Reads the code that someone chose, dropped or pasted. All of it happens on their own computer: nothing is sent from
 * here, and what may hold passwords isn't even opened.
 */
import { cleanText, hashOf, isGoodPath, startOf } from "../lib/clean"
import { ignoresOf, type Ignores } from "../lib/ignore"
import { kindOf } from "../lib/language"
import { apart, projectName, type Pasted } from "../lib/paste"
import { isPacked, reasonFor, reasonIn, type Reason } from "../lib/skip"
import { placeFor, startFor, type Known } from "../lib/update"

/** A file or a folder on this computer, however it was chosen. */
export type Entry =
  | { kind: "file"; name: string; open: () => Promise<Blob> }
  | { kind: "folder"; name: string; list: () => Promise<Entry[]> }

/** A file that can be sent. */
export type Ready = { path: string; text: string; hash: string; lines: number }
/** A folder that was left out has a slash at its end. */
export type LeftOut = { path: string; reason: Reason }

export type Draft = {
  name: string
  files: Ready[]
  left: LeftOut[]
  /** The folders that were given with all there is in them. "" is the whole project. */
  whole: string[]
  /** What the folder is called that was chosen, when it was one. */
  folder: string | null
  /** How many passwords and keys were taken out of the text. */
  hidden: number
}

export type Progress = { found: number; read: number }

/** No code is longer than this. Reading it would only fill the memory. */
const LARGEST = 100_000_000
/** Of data, only the start is kept, so no more is read. */
const DATA_READ = 400_000
const AT_ONCE = 8

/** Does something with every item, a few at a time. */
export async function each<T>(
  items: T[],
  atOnce: number,
  work: (item: T) => Promise<void>
) {
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(atOnce, items.length) }, async () => {
      while (next < items.length) await work(items[next++])
    })
  )
}

/** The text of a file, as most editors would read it. Null: it isn't text. */
function decoded(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xfe)
    return new TextDecoder("utf-16le").decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff)
    return new TextDecoder("utf-16be").decode(bytes)
  if (bytes.subarray(0, 8000).includes(0)) return null
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    // Older files use one byte for every letter.
    return new TextDecoder("windows-1252").decode(bytes)
  }
}

type Found = { path: string; open: () => Promise<Blob> }

/** Goes through folders, without opening those that hold nothing of the person's own. */
async function walk(
  entries: Entry[],
  base: string,
  ignores: { base: string; leaves: Ignores }[],
  into: { found: Found[]; left: LeftOut[] },
  onFound: () => void,
  signal: AbortSignal
): Promise<void> {
  signal.throwIfAborted()
  const git = entries.find(
    (entry) => entry.kind === "file" && entry.name === ".gitignore"
  )
  let rules = ignores
  if (git?.kind === "file")
    try {
      const leaves = ignoresOf(await (await git.open()).text())
      rules = [...ignores, { base, leaves }]
    } catch {
      // Without it, there is only more to read.
    }
  const isIgnored = (path: string, isFolder: boolean) =>
    rules.some(({ base, leaves }) => leaves(path.slice(base.length), isFolder))

  for (const entry of entries) {
    const path = base + entry.name
    if (entry.kind === "file") {
      const reason =
        reasonFor(path) ?? (isIgnored(path, false) ? "ignored" : null)
      if (reason) into.left.push({ path, reason })
      else if (isGoodPath(path)) into.found.push({ path, open: entry.open })
      onFound()
      continue
    }
    const reason =
      reasonFor(`${path}/x`) ?? (isIgnored(path, true) ? "ignored" : null)
    if (reason) {
      into.left.push({ path: `${path}/`, reason })
      continue
    }
    let inside: Entry[]
    try {
      inside = await entry.list()
    } catch (error) {
      if (signal.aborted) throw error
      into.left.push({ path: `${path}/`, reason: "unreadable" })
      continue
    }
    await walk(inside, `${path}/`, rules, into, onFound, signal)
  }
}

/** A text as it is kept, or why it is left out. */
export function readyFrom(
  path: string,
  raw: string
): { file: Ready; hidden: number } | { reason: Reason } {
  const { text, hidden } = cleanText(raw)
  const reason = reasonIn(path, text)
  if (reason) return { reason }
  const kept = kindOf(path) === "data" ? startOf(text) : text
  return {
    file: {
      path,
      text: kept,
      hash: hashOf(kept),
      lines: kept.split("\n").length,
    },
    hidden,
  }
}

async function readOne({
  path,
  open,
}: Found): Promise<ReturnType<typeof readyFrom>> {
  try {
    const blob = await open()
    if (blob.size > LARGEST) return { reason: "unreadable" }
    const part =
      kindOf(path) === "data" && blob.size > DATA_READ
        ? blob.slice(0, DATA_READ)
        : blob
    const bytes = new Uint8Array(await part.arrayBuffer())
    if (isPacked(bytes)) return { reason: "packed" }
    const text = decoded(bytes)
    return text === null ? { reason: "binary" } : readyFrom(path, text)
  } catch {
    return { reason: "unreadable" }
  }
}

const byPath = (a: { path: string }, b: { path: string }) =>
  a.path < b.path ? -1 : a.path > b.path ? 1 : 0

/** Reads everything that was chosen. */
export async function gather(
  entries: Entry[],
  {
    signal = new AbortController().signal,
    onProgress = () => {},
  }: { signal?: AbortSignal; onProgress?: (progress: Progress) => void } = {}
): Promise<Draft> {
  const progress = { found: 0, read: 0 }
  const into: { found: Found[]; left: LeftOut[] } = { found: [], left: [] }
  const onFound = () => {
    progress.found++
    onProgress({ ...progress })
  }
  const folders = entries.filter((entry) => entry.kind === "folder")
  // One folder is the project itself. Of several, each is a part of it.
  const only = entries.length === 1 ? folders[0] : undefined
  for (const folder of folders)
    await walk(
      await folder.list(),
      only ? "" : `${folder.name}/`,
      [],
      into,
      onFound,
      signal
    )
  // Files that were chosen one by one can have the same name.
  const alone = entries.filter((entry) => entry.kind === "file")
  const names = apart(alone.map(({ name }) => ({ path: name, text: "" })))
  for (const [index, { path }] of names.entries()) {
    const reason = reasonFor(path)
    if (reason) into.left.push({ path, reason })
    else into.found.push({ path, open: alone[index].open })
    onFound()
  }

  const files: Ready[] = []
  const { left } = into
  let hidden = 0
  progress.found = into.found.length
  await each(into.found, AT_ONCE, async (found) => {
    signal.throwIfAborted()
    const read = await readOne(found)
    if ("reason" in read) left.push({ path: found.path, reason: read.reason })
    else {
      files.push(read.file)
      hidden += read.hidden
    }
    progress.read++
    onProgress({ ...progress })
  })
  signal.throwIfAborted()
  files.sort(byPath)
  left.sort(byPath)
  return {
    name: only?.name ?? projectName(files),
    files,
    left,
    whole: only ? [""] : folders.map(({ name }) => `${name}/`),
    folder: only?.name ?? null,
    hidden,
  }
}

/** The same for a text that was pasted, once it is known which files are in it. */
export function draftFrom(pasted: Pasted[]): Draft {
  const files: Ready[] = []
  const left: LeftOut[] = []
  let hidden = 0
  for (const { path, text } of pasted) {
    const reason = isGoodPath(path) ? reasonFor(path) : "unreadable"
    // Someone who pastes a file wants to have it read, whoever wrote it.
    if (reason && reason !== "generated" && reason !== "junk") {
      left.push({ path, reason })
      continue
    }
    const ready = readyFrom(path, text)
    if ("reason" in ready) left.push({ path, reason: ready.reason })
    else {
      files.push(ready.file)
      hidden += ready.hidden
    }
  }
  return {
    name: projectName(pasted),
    files: files.sort(byPath),
    left,
    whole: [],
    folder: null,
    hidden,
  }
}

/** Files that were chosen after the first ones. A file that is there already is the newer one. */
export function together(first: Draft, more: Draft): Draft {
  const paths = new Set(more.files.map(({ path }) => path))
  return {
    ...first,
    files: [
      ...first.files.filter(({ path }) => !paths.has(path)),
      ...more.files,
    ].sort(byPath),
    left: [...first.left, ...more.left],
    whole: [...new Set([...first.whole, ...more.whole])],
    hidden: first.hidden + more.hidden,
  }
}

/** Puts what was chosen where it belongs in a codebase that is there already. */
export function fitted(draft: Draft, known: Known[], missing: string[]): Draft {
  const { files, folder } = draft
  if (folder === null)
    return {
      ...draft,
      files: files.map((file) =>
        file.path.includes("/")
          ? file
          : { ...file, path: placeFor(file.path, known, missing) }
      ),
    }
  const start = startFor(
    folder,
    files.map(({ path }) => path),
    known
  )
  if (!start) return draft
  return {
    ...draft,
    files: files.map((file) => ({ ...file, path: start + file.path })),
    left: draft.left.map((one) => ({ ...one, path: start + one.path })),
    whole: [start],
  }
}

/* The ways to choose something in a browser */

const fromFile = (file: File): Entry => ({
  kind: "file",
  name: file.name,
  open: async () => file,
})

type Handle = {
  kind: "file" | "directory"
  name: string
  getFile: () => Promise<File>
  values: () => AsyncIterable<Handle>
}

const fromHandle = (handle: Handle): Entry =>
  handle.kind === "file"
    ? { kind: "file", name: handle.name, open: () => handle.getFile() }
    : {
        kind: "folder",
        name: handle.name,
        list: async () => {
          const inside: Entry[] = []
          for await (const one of handle.values()) inside.push(fromHandle(one))
          return inside
        },
      }

type FolderPicker = (options: { id: string; mode: "read" }) => Promise<unknown>
const folderPicker = () =>
  (window as { showDirectoryPicker?: FolderPicker }).showDirectoryPicker

/** Whether this browser can hand over a folder without reading all of it first. */
export const canWalk = () => typeof folderPicker() === "function"
export const canChooseFolder = () =>
  canWalk() || "webkitdirectory" in HTMLInputElement.prototype

/** Lets someone choose a folder. Null: they changed their mind. */
export async function chooseFolder(): Promise<Entry[] | null> {
  try {
    const picked = await folderPicker()!.call(window, {
      id: "codebase",
      mode: "read",
    })
    return [fromHandle(picked as Handle)]
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError")
      return null
    throw error
  }
}

/** The files of an <input>. Those of a folder come as one long list, with their paths. */
export function fromInput(list: Iterable<File>): Entry[] {
  type Folder = { files: Entry[]; folders: Map<string, Folder> }
  const newFolder = (): Folder => ({ files: [], folders: new Map() })
  const top = newFolder()
  for (const file of list) {
    let at = top
    for (const name of file.webkitRelativePath.split("/").slice(0, -1)) {
      const next = at.folders.get(name) ?? newFolder()
      at.folders.set(name, next)
      at = next
    }
    at.files.push(fromFile(file))
  }
  const entriesOf = ({ files, folders }: Folder): Entry[] => [
    ...files,
    ...[...folders].map(
      ([name, folder]): Entry => ({
        kind: "folder",
        name,
        list: async () => entriesOf(folder),
      })
    ),
  ]
  return entriesOf(top)
}

const fromSystem = (entry: FileSystemEntry): Entry =>
  entry.isFile
    ? {
        kind: "file",
        name: entry.name,
        open: () =>
          new Promise((resolve, reject) =>
            (entry as FileSystemFileEntry).file(resolve, reject)
          ),
      }
    : {
        kind: "folder",
        name: entry.name,
        list: async () => {
          const reader = (entry as FileSystemDirectoryEntry).createReader()
          const inside: Entry[] = []
          for (;;) {
            // It gives a hundred at a time, and nothing when that was all.
            const some = await new Promise<FileSystemEntry[]>(
              (resolve, reject) => reader.readEntries(resolve, reject)
            )
            if (!some.length) return inside
            inside.push(...some.map(fromSystem))
          }
        },
      }

/** What was dropped on the page. It has to be asked right away: the browser forgets it a moment later. */
export function fromDrop(data: DataTransfer): Entry[] {
  const entries = [...data.items].flatMap((item) => {
    if (item.kind !== "file") return []
    const entry = item.webkitGetAsEntry?.()
    if (entry) return [fromSystem(entry)]
    const file = item.getAsFile()
    return file ? [fromFile(file)] : []
  })
  return entries.length ? entries : [...data.files].map(fromFile)
}
