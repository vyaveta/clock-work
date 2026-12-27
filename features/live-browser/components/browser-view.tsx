"use client"

import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type RefObject,
} from "react"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CircleStopIcon,
  RotateCwIcon,
  XIcon,
} from "lucide-react"
import { useMutation } from "@tanstack/react-query"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { useTRPC } from "@/trpc/client"
import { LiveConnection, type LiveState } from "../client/connection"
import { showSite, tellOwnUse } from "../client/current"
import { LiveScreen } from "./live-screen"
import { SiteQuestion } from "./site-question"
import { StartScreen } from "./start-screen"

/** A browser that runs on the person's own computer, shown here. See documentation/PIKA_BROWSER.md. */
export function BrowserView() {
  const trpc = useTRPC()
  const { mutateAsync: makeTicket } = useMutation(
    trpc.computers.liveTicket.mutationOptions()
  )
  const [connection] = useState(() => new LiveConnection())
  const state = useSyncExternalStore(
    connection.subscribe,
    connection.snapshot,
    connection.snapshot
  )
  /**
   * Where typing goes once it opens: to the site when it was opened with an address, and else to the address bar. To
   * neither when Pika opened it, as the person may be typing to Pika.
   */
  const [typing, setTyping] = useState<"bar" | "site" | null>("bar")
  const room = useRef<HTMLDivElement>(null)
  const address = useRef<HTMLInputElement>(null)

  useEffect(() => {
    connection.listen({
      notice: (text) => void toast(text),
      copied: (text) =>
        void navigator.clipboard
          .writeText(text)
          .catch(() => toast.error("Your browser didn't allow copying.")),
      used: tellOwnUse,
    })
    return () => connection.disconnect()
  }, [connection])

  const open = (to?: string, by?: "pika") => {
    setTyping(by ? null : to ? "site" : "bar")
    const box = room.current?.getBoundingClientRect()
    void connection.open({
      ticket: async () => (await makeTicket()).ticket,
      hello: {
        width: Math.max(1, box?.width ?? 1_280),
        height: Math.max(1, box?.height ?? 800),
        density: Math.max(0.5, Math.min(8, window.devicePixelRatio || 1)),
        language: /^[A-Za-z0-9-]{2,20}$/.test(navigator.language)
          ? navigator.language
          : "en",
      },
      to,
    })
  }

  // Pika uses it only while this page shows it.
  const openForPika = useEffectEvent(() => open(undefined, "pika"))
  useEffect(
    () => showSite({ connection, open: () => openForPika() }),
    [connection]
  )

  return (
    <div className="flex h-[calc(100svh-3.5rem)] min-h-80 flex-col">
      <h1 className="sr-only">Browser</h1>
      {state.phase === "open" && (
        <Toolbar
          connection={connection}
          state={state}
          address={address}
          ready={typing === "bar"}
        />
      )}
      <div ref={room} data-pika="private" className="relative min-h-0 flex-1">
        {state.phase === "open" ? (
          <>
            <LiveScreen
              connection={connection}
              state={state}
              ready={typing === "site"}
              onLeave={() => address.current?.select()}
            />
            {state.page?.loading && <LoadingBar />}
            {typing === "bar" && !state.page?.url && !state.page?.loading && (
              <Blank />
            )}
          </>
        ) : (
          <StartScreen state={state} onOpen={open} />
        )}
      </div>
      {state.question && (
        <SiteQuestion
          question={state.question}
          host={hostOf(state.page?.url)}
          onAnswer={(yes, text) => connection.answer(yes, text)}
        />
      )}
    </div>
  )
}

function hostOf(url: string | undefined) {
  try {
    return new URL(url ?? "").host
  } catch {
    return "This page"
  }
}

/** Along the top of the picture, where people look after a click. The address bar says it too. */
function LoadingBar() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 h-0.75 overflow-hidden bg-primary/20"
    >
      <div className="site-loading h-full w-1/3 bg-primary" />
    </div>
  )
}

function Blank() {
  return (
    <p className="pointer-events-none absolute inset-x-0 top-1/3 px-6 text-center text-sm text-neutral-600">
      Type a web address or a search above.
    </p>
  )
}

function Toolbar({
  connection,
  state: { page },
  address,
  ready,
}: {
  connection: LiveConnection
  state: LiveState
  address: RefObject<HTMLInputElement | null>
  /** To be typed in right away. */
  ready: boolean
}) {
  const loading = page?.loading ?? false
  return (
    <div
      role="toolbar"
      aria-label="Browser"
      className="flex shrink-0 items-center gap-1 border-b bg-background px-2 py-1.5"
    >
      <Button
        variant="ghost"
        size="icon"
        aria-label="Back"
        title="Back"
        disabled={!page?.back}
        onClick={() => connection.send({ t: "back" })}
      >
        <ArrowLeftIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Forward"
        title="Forward"
        disabled={!page?.forward}
        onClick={() => connection.send({ t: "forward" })}
      >
        <ArrowRightIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={loading ? "Stop loading" : "Reload"}
        title={loading ? "Stop loading" : "Reload"}
        disabled={!page?.url && !loading}
        onClick={() => connection.send({ t: loading ? "halt" : "reload" })}
      >
        {loading ? <XIcon /> : <RotateCwIcon />}
      </Button>
      <Address
        url={page?.url ?? ""}
        title={page?.title ?? ""}
        loading={loading}
        field={address}
        ready={ready}
        onGo={(to) => connection.send({ t: "go", to })}
      />
      <Button
        variant="outline"
        className="ml-1"
        title="Closes this browser and forgets what was done in it"
        onClick={() => connection.stop()}
      >
        <CircleStopIcon className="text-destructive" />
        Stop
      </Button>
    </div>
  )
}

function Address({
  url,
  title,
  loading,
  field,
  ready,
  onGo,
}: {
  url: string
  title: string
  loading: boolean
  field: RefObject<HTMLInputElement | null>
  ready: boolean
  onGo: (to: string) => void
}) {
  /** What is being typed. Null while nobody is, and the page's own address shows. */
  const [typed, setTyped] = useState<string | null>(null)
  const go = (event: FormEvent) => {
    event.preventDefault()
    const to = (typed ?? url).trim()
    if (to) onGo(to.slice(0, 4_000))
    field.current?.blur()
  }
  return (
    <form
      onSubmit={go}
      data-pika="private"
      className="relative mx-1 min-w-0 flex-1"
    >
      <Input
        ref={field}
        autoFocus={ready && !url}
        value={typed ?? url}
        onChange={(event) => setTyped(event.target.value)}
        onFocus={(event) => event.target.select()}
        onBlur={() => setTyped(null)}
        onKeyDown={(event) => {
          if (event.key === "Escape") event.currentTarget.blur()
        }}
        aria-label="Address or search"
        title={title || undefined}
        placeholder="Web address or search"
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        className="pr-8"
      />
      {loading && (
        <Spinner className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" />
      )}
    </form>
  )
}
