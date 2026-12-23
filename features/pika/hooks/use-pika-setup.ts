"use client"

import { useCallback } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { useTRPC } from "@/trpc/client"
import { hurdleOf } from "../client/hurdle"
import {
  chainFor,
  restFor,
  type Failure,
  type Link,
  type SavedKey,
  type Status,
} from "../lib/chain"
import type { Job, ServiceId } from "../services"
import { defaultSettings, type PikaSettings } from "../settings"

export type Setup = {
  settings: PikaSettings
  /** The app's database is ready to keep the settings. */
  ready: boolean
  keys: SavedKey[]
  statuses: Status[]
}

const START: Setup = {
  settings: defaultSettings(),
  ready: true,
  keys: [],
  statuses: [],
}

export const slotsFor = (settings: PikaSettings, job: Job) =>
  job === "live" ? [settings.live] : settings[job]

/** The services that could do a job right now, in the person's order. */
export const usableLinks = (
  { settings, keys, statuses }: Setup,
  job: Job
): Link[] =>
  chainFor(job, slotsFor(settings, job), { keys, statuses }).filter(
    (link) => !hurdleOf(job, link, settings.language)
  )

const SOON_MS = 45_000

/** The first service that only had too much to do at once, and can do a job again in a moment. */
export function linkSoon({ settings, keys, statuses }: Setup, job: Job) {
  const now = Date.now()
  const [first] = chainFor(job, slotsFor(settings, job), { keys, statuses })
    .flatMap((link) => {
      const { problem } = link
      return problem?.kind === "resting" &&
        problem.reason === "busy" &&
        problem.until.getTime() - now < SOON_MS
        ? [{ link, until: problem.until }]
        : []
    })
    .sort((a, b) => a.until.getTime() - b.until.getTime())
  return first ?? null
}

/** How the person has set up Pika. Changes show at once and are saved behind the scenes. */
export function usePikaSetup() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const options = trpc.pika.setup.queryOptions()
  const query = useQuery({ ...options, staleTime: 60_000 })

  /** The latest, also between two renders: a service that just failed must not be asked again. */
  const now = useCallback(
    (): Setup => queryClient.getQueryData(trpc.pika.setup.queryKey()) ?? START,
    [queryClient, trpc]
  )
  const change = useCallback(
    (update: (setup: Setup) => Setup) => {
      void queryClient.cancelQueries({ queryKey: trpc.pika.setup.queryKey() })
      queryClient.setQueryData(trpc.pika.setup.queryKey(), update(now()))
    },
    [now, queryClient, trpc]
  )

  /** Changing something stops a refresh that is on its way, which may have brought a new key. So it is made up for. */
  const refresh = useCallback(
    () =>
      void queryClient.invalidateQueries({
        queryKey: trpc.pika.setup.queryKey(),
      }),
    [queryClient, trpc]
  )
  const { mutate: store } = useMutation(
    trpc.pika.save.mutationOptions({
      // One after another, so an older change can't overtake a newer one.
      scope: { id: "pika-settings" },
      onSuccess: () => {
        // With another one waiting, the answer would be out of date again.
        const waiting = queryClient.isMutating({
          mutationKey: trpc.pika.save.mutationKey(),
        })
        if (waiting <= 1) refresh()
      },
      // It stays as the person set it for this visit, and they are told it isn't kept.
      onError: (error) => toast.error(error.message, { id: "pika-settings" }),
    })
  )
  const { mutate: storeRest } = useMutation(
    trpc.pika.rest.mutationOptions({ onSuccess: refresh })
  )
  const { mutate: storeWake } = useMutation(
    trpc.pika.wake.mutationOptions({ onSuccess: refresh })
  )

  const save = useCallback(
    (update: Partial<PikaSettings>) => {
      const settings = { ...now().settings, ...update }
      change((setup) => ({ ...setup, settings }))
      store({ settings })
    },
    [change, now, store]
  )

  /** Has a service rest after it failed. The server knows of all but a live conversation, which it isn't part of. */
  const noteFailure = useCallback(
    (job: Job, link: Link, failure: Failure) => {
      const until = restFor(failure)
      if (!until) return
      const { reason } = failure
      const status: Status = {
        job,
        service: link.service.id,
        credentialId: link.key?.id ?? null,
        restingUntil: until.toISOString(),
        reason,
      }
      const same = (item: Status) =>
        item.job === job && item.service === status.service
      change((setup) => ({
        ...setup,
        statuses: [
          ...setup.statuses.filter((item) => !same(item)),
          { ...setup.statuses.find(same), ...status },
        ],
      }))
      if (
        job === "live" &&
        (reason === "quota" ||
          reason === "key" ||
          reason === "setup" ||
          reason === "busy")
      )
        storeRest({
          job,
          service: status.service,
          credentialId: status.credentialId,
          reason,
        })
    },
    [change, storeRest]
  )

  /** Has a resting service try again. */
  const wake = useCallback(
    (job: Job, service: ServiceId) => {
      change((setup) => ({
        ...setup,
        statuses: setup.statuses.map((item) =>
          item.job === job && item.service === service
            ? { ...item, restingUntil: null, reason: null }
            : item
        ),
      }))
      storeWake({ job, service })
    },
    [change, storeWake]
  )

  return {
    ...(query.data ?? START),
    loading: query.isPending,
    /** It is being fetched again, for example because a key was added. */
    refreshing: query.isFetching,
    failed: query.isError && !query.data,
    retry: () => void query.refetch(),
    refresh,
    now,
    save,
    noteFailure,
    wake,
  }
}
export type PikaSetup = ReturnType<typeof usePikaSetup>
