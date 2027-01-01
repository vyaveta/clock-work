"use client"

import { useCallback, useState } from "react"
import Link from "next/link"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  InfoIcon,
  LockKeyholeIcon,
  ShieldCheckIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { PickDatabase } from "@/features/databases/components/pick-database"
import { DatabaseSteps, HowTo } from "@/features/documents/components/get-ready"
import { newDatabaseFrom } from "@/features/pika/lib/guides"
import { cn } from "@/lib/utils"
import { useTRPC } from "@/trpc/client"
import { IDLE_MS, KEEPER_PAGE } from "../options"
import * as api from "../client/api"
import { useIdle, useVault, type Session } from "../hooks/use-vault"
import type { KeeperOverview } from "../server/service"
import type { Attempts, Locks } from "../types"
import { Chat } from "./chat"
import { SavedList } from "./saved-list"
import { Security } from "./security"
import { Setup } from "./setup"
import { Unlock } from "./unlock"

const plural = (count: number, one: string) =>
  `${count} ${count === 1 ? one : `${one}s`}`

/** A database of the person's own is needed first. */
function GetReady({ overview }: { overview: KeeperOverview }) {
  const { place, databases } = overview
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const isLost = place.kind === "lost"
  return (
    <section className="mx-auto w-full max-w-2xl space-y-4 rounded-xl border bg-card p-5">
      <div>
        <h2 className="text-lg font-medium">
          {isLost
            ? "Connect your database again"
            : place.kind === "choose"
              ? "Which database should your vault be in?"
              : "First, a database of your own"}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {isLost
            ? `Your vault is in ${place.address}, which is not connected any more. Paste its connection URL again, and everything is back.`
            : "Your vault is kept in a database that belongs to you. It only ever gets what is locked already, so nobody can read it there."}
        </p>
      </div>
      {databases.length > 0 && (
        <PickDatabase
          databases={databases}
          use={api.chooseDatabase}
          onUsed={() =>
            queryClient.invalidateQueries(trpc.keeper.overview.pathFilter())
          }
        />
      )}
      <Button asChild variant={place.kind === "choose" ? "outline" : "default"}>
        <Link href={newDatabaseFrom(KEEPER_PAGE)}>
          {place.kind === "choose" ? "Connect another" : "Paste its URL"}
        </Link>
      </Button>
      {place.kind !== "choose" && (
        <HowTo
          label={
            isLost
              ? "Show me where to find it"
              : "Show me how to make a free one"
          }
        >
          <DatabaseSteps />
        </HowTo>
      )}
    </section>
  )
}

const dayAndTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  })

/** Someone was at the questions. If it wasn't the owner, they have to know. */
function AttemptsNote({
  attempts: { opened, wrong, times },
  onSeen,
}: {
  attempts: Attempts
  onSeen: () => void
}) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm"
    >
      <TriangleAlertIcon
        aria-hidden
        className="size-4 shrink-0 text-destructive"
      />
      <p className="min-w-0 flex-1 basis-60">
        {opened &&
          `Your vault was opened with your three questions on ${dayAndTime(opened)}. `}
        {wrong &&
          `${plural(times, "wrong try").replace(
            "trys",
            "tries"
          )} at your questions, the last on ${dayAndTime(wrong)}. `}
        If that wasn&apos;t you, change your account password and your
        questions.
      </p>
      <Button type="button" size="sm" variant="outline" onClick={onSeen}>
        It was me
      </Button>
    </div>
  )
}

function OpenVault({
  session,
  change,
  attempts,
  onSeen,
  onLock,
  onErased,
}: {
  session: Session
  change: (update: (session: Session) => Session) => void
  attempts: Attempts | null
  onSeen: () => void
  onLock: () => void
  onErased: () => void
}) {
  const actions = useVault(session, change)
  const [view, setView] = useState<"chat" | "saved">("chat")
  const [security, setSecurity] = useState(false)
  useIdle(IDLE_MS, () => {
    onLock()
    toast("Your vault was locked", {
      description: "Nobody touched it for 5 minutes.",
    })
  })
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="What to show"
          className="flex rounded-lg border bg-muted/50 p-0.5 lg:hidden"
        >
          {(
            [
              ["chat", "Chat"],
              ["saved", `Saved (${session.entries.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => setView(id)}
              className={cn(
                "rounded-md px-3 py-1 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                view === id
                  ? "bg-background font-medium shadow-sm"
                  : "text-muted-foreground"
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="hidden text-sm text-muted-foreground lg:block">
          Open on this page only. It locks after 5 minutes without a touch, and
          when you leave the page.
        </p>
        <div className="ml-auto flex gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setSecurity(true)}
          >
            <ShieldCheckIcon />
            Security
          </Button>
          <Button type="button" size="sm" onClick={onLock}>
            <LockKeyholeIcon />
            Lock
          </Button>
        </div>
      </div>
      {attempts && <AttemptsNote attempts={attempts} onSeen={onSeen} />}
      {session.broken > 0 && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-xl border p-3 text-sm"
        >
          <InfoIcon aria-hidden className="size-4 shrink-0" />
          {plural(session.broken, "entry").replace("entrys", "entries")}{" "}
          couldn&apos;t be opened. Something outside Clock Work changed it in
          your database.
        </p>
      )}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className={cn(view !== "chat" && "max-lg:hidden")}>
          <Chat actions={actions} onLock={onLock} />
        </div>
        <div className={cn(view !== "saved" && "max-lg:hidden")}>
          <SavedList actions={actions} />
        </div>
      </div>
      <Security
        vault={session.vault}
        open={security}
        onOpenChange={setSecurity}
        onErased={onErased}
        onChanged={(locks: Partial<Locks>) =>
          change((now) => ({
            ...now,
            vault: { ...now.vault, locks: { ...now.vault.locks, ...locks } },
          }))
        }
      />
    </div>
  )
}

const VAULT = ["secret-keeper", "vault"]

/** The locked vault from the database, and what to show for it. */
function Gate() {
  const queryClient = useQueryClient()
  const trpc = useTRPC()
  const [session, setSession] = useState<Session | null>(null)
  const { data, error, refetch, isFetching } = useQuery({
    queryKey: VAULT,
    queryFn: async () => {
      try {
        return await api.openVault()
      } catch (problem) {
        // Not connected any more: the page asks for it.
        if (problem instanceof api.KeeperProblem && problem.status === 424)
          void queryClient.invalidateQueries(trpc.keeper.overview.pathFilter())
        throw problem
      }
    },
    // Only what is locked is in here. Nothing of it stays when the page is left.
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const change = useCallback(
    (update: (session: Session) => Session) =>
      setSession((now) => now && update(now)),
    []
  )
  const lock = useCallback(() => {
    setSession(null)
    void refetch()
  }, [refetch])

  if (session)
    return (
      <OpenVault
        session={session}
        change={change}
        attempts={data?.attempts ?? null}
        onSeen={() => {
          queryClient.setQueryData<typeof data>(
            VAULT,
            (now) => now && { ...now, attempts: null }
          )
          void api.attemptsSeen().catch(() => undefined)
        }}
        onLock={lock}
        onErased={lock}
      />
    )
  // What is shown after locking has to be what is in the database by now.
  if (isFetching)
    return (
      <div
        role="status"
        className="mx-auto max-w-md space-y-4 rounded-xl border bg-card p-6"
      >
        <span className="sr-only">Opening your database</span>
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-9" />
        <Skeleton className="h-9" />
        <p className="text-center text-xs text-muted-foreground">
          A free database can take a few seconds to wake up.
        </p>
      </div>
    )
  if (error || !data)
    return (
      <div
        role="alert"
        className="mx-auto max-w-md space-y-3 rounded-xl border bg-card p-6 text-sm"
      >
        <p>{api.messageOf(error)}</p>
        <Button type="button" size="sm" onClick={() => void refetch()}>
          Try again
        </Button>
      </div>
    )
  return data.vault ? (
    <Unlock
      vault={data.vault}
      entries={data.entries}
      onOpen={setSession}
      onErased={lock}
    />
  ) : (
    <Setup onOpen={setSession} />
  )
}

/** Secret Keeper: passwords and private notes that only their owner can read. */
export function KeeperHome({ initial }: { initial: KeeperOverview }) {
  const trpc = useTRPC()
  const { data: overview } = useQuery(
    trpc.keeper.overview.queryOptions(undefined, { initialData: initial })
  )
  const { place } = overview
  return (
    // Sentry's recordings leave this out, and Pika doesn't read it (it is off on this page anyway).
    <div
      data-sentry-block
      data-pika="secret"
      className="mx-auto w-full max-w-6xl space-y-5 px-4 pt-6 pb-24 sm:px-6 lg:pt-8"
    >
      <header>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Secret Keeper
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Passwords and private notes, locked on your device before they are
          saved. No AI sees them, and Pika is off on this page.
        </p>
      </header>
      {place.kind === "ready" ? (
        <Gate key={place.database.id} />
      ) : (
        <GetReady overview={overview} />
      )}
    </div>
  )
}
