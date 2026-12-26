import { queryOptions, type QueryClient } from "@tanstack/react-query"
import type { Codebase, Note } from "../types"
import { isLost, listCodebases, openCodebase, readCode } from "./api"

/** What was read from someone's own database, kept while the app is open. */

const shared = {
  // Everything that changes it goes through this page, which keeps up with it by itself.
  staleTime: Infinity,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
  // A sleeping database takes a moment to wake up. One that isn't connected won't come back by itself.
  retry: (count: number, error: Error) => count < 1 && !isLost(error),
} as const

/** The codebases in one of someone's databases. */
export const listOptions = (database: string) =>
  queryOptions({
    queryKey: ["codebases", database],
    queryFn: async () => (await listCodebases()).codebases,
    ...shared,
    // Another device can have added one.
    staleTime: 30_000,
  })

export const codebaseOptions = (id: string) =>
  queryOptions({
    queryKey: ["codebase", id],
    queryFn: () => openCodebase(id),
    ...shared,
  })

/** `hash` belongs to the text, so another version of the file is another entry. `line`: only for very long files. */
export const codeOptions = (
  id: string,
  { path, hash }: { path: string; hash: string },
  line?: number
) =>
  queryOptions({
    queryKey: ["codebase-code", id, path, hash, line ?? 1],
    queryFn: () => readCode(id, path, line),
    ...shared,
  })

/** Shows a note that was just written, in place of the one before. */
export const putNote = (client: QueryClient, id: string, note: Note) =>
  client.setQueryData(
    codebaseOptions(id).queryKey,
    (codebase): Codebase | undefined =>
      codebase && {
        ...codebase,
        notes: [
          ...codebase.notes.filter(
            ({ target, level }) =>
              target !== note.target || level !== note.level
          ),
          note,
        ],
      }
  )
