"use client"

import { useCallback, useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useStore } from "jotai"
import { localDay } from "@/features/learning/lib/dates"
import { onOwnUse } from "@/features/live-browser/client/current"
import { hushMusic } from "@/features/music/components/music-player"
import { editorAtom } from "@/store/atoms"
import { useTRPC } from "@/trpc/client"
import { askToThink } from "../client/api"
import { audioContext } from "../client/audio"
import { deviceVoices } from "../client/browser-voice"
import { startKokoro } from "../client/kokoro"
import { listen } from "../client/listen"
import { findsNow, forgetFinds } from "../client/finds"
import { talkLive } from "../client/live"
import { noteMissed } from "../client/missed"
import { loaded, readScreen } from "../client/page"
import { makeRoom } from "../client/panel"
import { openWorkflowId, useRunner } from "../client/runner"
import { connect, giveWay, stopPika } from "../client/session"
import {
  ownHands,
  seeSite,
  siteOpen,
  siteScreen,
  startAtSite,
} from "../client/site"
import { speak } from "../client/speak"
import { forAi } from "../lib/caution"
import { showsOnPage } from "../lib/commands"
import { nodeLabel } from "../lib/describe"
import { MOST_SCREEN, type View } from "../lib/prompt"
import { screenText, type Screen } from "../lib/screen"
import { openFileId } from "../lib/topics/files"
import { linkBack, usableLinks, usePikaSetup } from "./use-pika-setup"

const FRESH_MS = 60_000
/** A phone, where the whole panel covers what Pika does on the page. */
const PHONE = 640

/** Names for an AI to know about. Without them it does a little worse, so nothing is said when they don't load. */
const namesOf = async (names: Promise<string[]>, most: number) =>
  (await names.catch((): string[] => []))
    .slice(0, most)
    .map((name) => name.slice(0, 200))

/**
 * Connects the conversation to the app: the person's settings and keys, the page they are on, and what can be done
 * there. For the one place that shows Pika.
 */
export function usePika({
  userId,
  isAdmin,
  home,
  hidden,
}: {
  userId: string
  isAdmin: boolean
  /** The page that opens first for them. */
  home: string
  /** Pages they can't open. */
  hidden: string[]
}) {
  const setup = usePikaSetup()
  const { now, noteFailure, save, wake } = setup
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const store = useStore()

  const setSpeech = useCallback(
    (on: boolean) => save({ replies: on ? "always" : "never" }),
    [save]
  )
  const run = useRunner({ setSpeech, isAdmin, home, hidden })

  useEffect(() => {
    /** The steps on the canvas, in the order they are laid out. */
    const steps = () => {
      const editor = openWorkflowId() ? store.get(editorAtom) : null
      return (
        editor
          ?.getNodes()
          .sort((a, b) => a.position.x - b.position.x)
          .map(({ id, type = "" }) => ({ id, type })) ?? null
      )
    }

    const screen = () =>
      screenText(siteScreen() ?? readScreen(), forAi).slice(0, MOST_SCREEN)

    const view = async (): Promise<View> => {
      const [workflows, plans, languages, files] = await Promise.all([
        namesOf(
          queryClient
            .fetchQuery({
              ...trpc.workflows.getMany.queryOptions({
                page: 1,
                pageSize: 20,
                search: "",
              }),
              staleTime: FRESH_MS,
            })
            .then(({ items }) => items.map((item) => item.name)),
          20
        ),
        namesOf(
          queryClient
            .fetchQuery({
              ...trpc.learning.list.queryOptions(),
              staleTime: FRESH_MS,
            })
            .then((items) => items.map((item) => item.title)),
          20
        ),
        namesOf(
          queryClient
            .fetchQuery({
              ...trpc.languages.list.queryOptions(),
              staleTime: FRESH_MS,
            })
            .then((items) => items.map((item) => item.name)),
          20
        ),
        queryClient
          .fetchQuery({
            ...trpc.files.overview.queryOptions(),
            staleTime: FRESH_MS,
          })
          .then(({ files }) =>
            files.filter(
              ({ status, connected }) => status === "ready" && connected
            )
          )
          .catch(() => []),
      ])
      const fileId = openFileId(window.location.pathname)
      const id = openWorkflowId()
      const canvas = steps()
      const open =
        id && queryClient.getQueryData(trpc.workflows.getOne.queryKey({ id }))
      return {
        path: window.location.pathname.slice(0, 200),
        screen: screen(),
        admin: isAdmin,
        hidden,
        now: `${new Date().toLocaleString("en", { dateStyle: "full", timeStyle: "short" })}, ${Intl.DateTimeFormat().resolvedOptions().timeZone}`,
        workflow: canvas && {
          name: open ? open.name.slice(0, 200) : "Untitled",
          steps: canvas
            .filter(({ type }) => type !== "INITIAL")
            .slice(0, 60)
            .map(({ type }) => nodeLabel(type)),
        },
        workflows,
        plans,
        languages,
        files: files.slice(0, 20).map(({ name }) => name.slice(0, 200)),
        file: files.find(({ id }) => id === fileId)?.name.slice(0, 200) ?? null,
      }
    }

    connect({
      owner: userId,
      // Read when it is needed: "mute yourself" has to count for the very next answer.
      get settings() {
        return now().settings
      },
      links: (job) => usableLinks(now(), job),
      back: (job) => linkBack(now(), job),
      scene: () => {
        let seen: Screen | null = null
        return {
          path: window.location.pathname,
          canvas: steps(),
          isAdmin,
          today: localDay(),
          screen: () => (seen ??= siteScreen() ?? readScreen()),
          site: siteOpen(),
          found: findsNow(),
        }
      },
      see: () => {
        startAtSite()
        return seeSite()
      },
      loaded: async () => !siteOpen() && loaded(),
      view,
      screen,
      run: async (step, asked) => {
        const outcome = await run(step, asked)
        if (showsOnPage(step) && !outcome.failed) makeRoom(PHONE)
        return outcome
      },
      onFail: noteFailure,
      onBack: (job, { service }) => wake(job, service.id),
      hush: hushMusic,
      unlock: () => void audioContext(),
      speak,
      listen,
      think: askToThink,
      talkLive,
      onMissed: noteMissed,
    })
  }, [hidden, isAdmin, noteFailure, now, queryClient, run, store, trpc, userId, wake])

  // On a website the person's own hands go first.
  useEffect(
    () =>
      onOwnUse(() => {
        if (ownHands()) giveWay()
      }),
    []
  )

  // Closing it, or signing out, ends the conversation.
  useEffect(
    () => () => {
      stopPika()
      forgetFinds()
      hushMusic(false)
    },
    []
  )

  // Its voice takes a moment to start, so it gets ready while the person thinks of what to say.
  const first = setup.loading
    ? null
    : usableLinks(setup, "speak")[0]?.service.id
  useEffect(() => {
    if (first === "kokoro") startKokoro().catch(() => {})
    if (first === "browser") deviceVoices()
  }, [first])

  return setup
}
