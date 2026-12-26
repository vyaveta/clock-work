"use client"

import { useEffect, useSyncExternalStore } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient, type QueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { CODEBASES_PAGE } from "@/features/pika/lib/guides"
import * as api from "../client/api"
import { codebaseOptions } from "../client/queries"
import { createUploads, type Upload } from "../client/uploads"

/** Closing the page now would leave half a codebase behind. */
const warn = (event: BeforeUnloadEvent) => event.preventDefault()

/** What an upload needs of the page. It carries on without it, so the last page that was open counts. */
const page: { client: QueryClient | null; open: (path: string) => void } = {
  client: null,
  open: () => {},
}

const uploads = createUploads({
  hashes: api.listHashes,
  send: api.sendFiles,
  finish: api.finishCodebase,
  isPassing: (error) =>
    error instanceof api.CodebasesProblem &&
    (error.status === 0 || error.status === 429 || error.status >= 500) &&
    // A full database stays full.
    error.status !== 507,
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  onDone: (codebase) => {
    const { client } = page
    const { queryKey } = codebaseOptions(codebase.id)
    // One that was being opened in the meantime would come without its map.
    void client?.cancelQueries({ queryKey })
    client?.setQueryData(queryKey, codebase)
    void client?.invalidateQueries({ queryKey: ["codebases"] })
    const own = `${CODEBASES_PAGE}/${codebase.id}`
    if (location.pathname !== own)
      toast.success(`The map of ${codebase.name} is ready.`, {
        action: { label: "Open it", onClick: () => page.open(own) },
      })
  },
  onLeaving: (isBusy) => {
    if (isBusy) window.addEventListener("beforeunload", warn)
    else window.removeEventListener("beforeunload", warn)
  },
})

const NONE: readonly Upload[] = []

/** Code on its way into the person's database. */
export function useUploads() {
  const client = useQueryClient()
  const router = useRouter()
  useEffect(() => {
    page.client = client
    page.open = (path) => router.push(path)
  }, [client, router])
  const { subscribe, all, start, again, drop } = uploads
  return {
    all: useSyncExternalStore(subscribe, all, () => NONE),
    start,
    again,
    drop,
  }
}
