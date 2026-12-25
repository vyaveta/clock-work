"use client"

import { useCallback, useEffect, useRef } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { usePushDevice } from "@/features/notifications/hooks/use-push-device"
import { readBrowserPush } from "@/features/notifications/lib/push-client"
import { useTRPC } from "@/trpc/client"
import { picks } from "../lib/devices"
import type { DeviceChoice, QuestDevice } from "../types"

type Wanted = Pick<DeviceChoice, "all" | "sessions" | "subscriptions">

export const EVERY_DEVICE: Wanted = {
  all: true,
  sessions: [],
  subscriptions: [],
}
export const only = (devices: QuestDevice[]): Wanted => ({
  all: false,
  sessions: devices.flatMap(({ session }) => session ?? []),
  subscriptions: devices.flatMap(({ subscription }) => subscription ?? []),
})

/** Where someone is signed in, which of these devices get reminders, and push on the one they are looking at. */
export function useDevices() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const push = usePushDevice()
  const query = useQuery(trpc.quests.devices.queryOptions())
  const refresh = useCallback(
    () => queryClient.invalidateQueries(trpc.quests.devices.pathFilter()),
    [queryClient, trpc]
  )
  const { mutateAsync: link } = useMutation(
    trpc.quests.linkDevice.mutationOptions()
  )
  const choose = useMutation(
    trpc.quests.chooseDevices.mutationOptions({
      // It shows at once. Until it is saved, only the ticks are different.
      onMutate: async (wanted) => {
        const key = trpc.quests.devices.queryKey()
        await queryClient.cancelQueries({ queryKey: key })
        queryClient.setQueryData(
          key,
          (before) =>
            before && {
              devices: before.devices.map((device) => ({
                ...device,
                chosen: picks({ ...wanted, known: [] }, device),
                isNew: false,
              })),
              choice: wanted.all ? ("all" as const) : ("some" as const),
            }
        )
      },
      onSuccess: (answer) =>
        queryClient.setQueryData(trpc.quests.devices.queryKey(), answer),
      onError: (error) => {
        toast.error("Your devices couldn't be saved", {
          description: error.message,
        })
        void refresh()
      },
    })
  )

  const { kind } = push.state
  const here = query.data?.devices.find(({ current }) => current)
  /** Push is on in this browser, but the list doesn't know that it belongs to this sign-in. */
  const unknown = kind === "on" && here !== undefined && !here.push
  const linked = useRef(false)
  useEffect(() => {
    if (!unknown || linked.current) return
    linked.current = true
    void readBrowserPush()
      .then(async (browser) => {
        if (browser.kind !== "ready" || !browser.endpoint) return
        if ((await link({ endpoint: browser.endpoint })).linked) await refresh()
      })
      // Reminders still arrive here. It is only listed as another browser.
      .catch(() => undefined)
  }, [unknown, link, refresh])

  // It was turned on or off a moment ago.
  const before = useRef(kind)
  useEffect(() => {
    const changed = before.current !== kind && before.current !== "checking"
    before.current = kind
    if (changed) void refresh()
  }, [kind, refresh])

  return {
    push,
    devices: query.data?.devices ?? [],
    choice: query.data?.choice ?? null,
    loading: query.isPending,
    error: query.error,
    refetch: query.refetch,
    choose: (wanted: Wanted) => choose.mutate(wanted),
    choosing: choose.isPending,
  }
}
export type Devices = ReturnType<typeof useDevices>
