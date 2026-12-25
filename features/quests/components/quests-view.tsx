"use client"

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import Link from "next/link"
import { parseAsString, parseAsStringLiteral, useQueryState } from "nuqs"
import { useQueryClient } from "@tanstack/react-query"
import { PlusIcon } from "lucide-react"
import { toast } from "sonner"
import { ErrorState } from "@/components/error/error-state"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { AiState } from "@/features/documents/components/get-ready"
import { useToday } from "@/features/learning/components/use-today"
import { localDay } from "@/features/learning/lib/dates"
import type { PikaSetup } from "@/features/pika/hooks/use-pika-setup"
import { useTRPC } from "@/trpc/client"
import * as api from "../client/api"
import { createBoard, onQuestsChanged, START } from "../client/board"
import { tellSoon } from "../client/told"
import { useCalendar } from "../hooks/use-calendar"
import { useDevices } from "../hooks/use-devices"
import {
  QuestsContext,
  TABS,
  type Quests,
  type Tab,
  type Writing,
} from "../hooks/use-quests"
import { listed } from "../lib/days"
import { emptyDraft } from "../lib/draft"
import { dueOn, overdue } from "../lib/quest"
import type { Reward } from "../lib/reward"
import type { QuestsOverview } from "../server/overview"
import { Celebration } from "./celebration"
import { DatabaseList } from "./get-ready"
import { LevelBar } from "./level-bar"
import { QuestForm } from "./quest-form"
import { QuestSheet } from "./quest-sheet"
import { QuestsTab } from "./quests-tab"
import { SettingsTab } from "./settings-tab"
import { TalkTab } from "./talk-tab"
import { TimelineTab } from "./timeline-tab"
import { TodayTab } from "./today-tab"

const TAB_LABEL: Record<Tab, string> = {
  today: "Today",
  quests: "Quests",
  timeline: "Timeline",
  talk: "Talk with Pika",
  settings: "Settings",
}

/** Points and badges in passing. A finished quest and a new level get a window of their own. */
function cheer({ title, xp, badges }: Reward, undo?: () => void) {
  if (badges.length)
    toast.success(
      `New badge${badges.length > 1 ? "s" : ""}: ${listed(badges.map(({ label }) => label))}`,
      {
        id: `quest-badge-${badges[0].id}`,
        description: badges.map(({ about }) => about).join(" · "),
      }
    )
  // Last, so that "Undo" is on top.
  toast.success(`+${xp} XP`, {
    // The next one takes its place, so that ten ticks aren't ten messages.
    id: "quest-xp",
    description: title,
    // An open quest would else keep it from being pressed.
    className: "pointer-events-auto",
    action: undo && { label: "Undo", onClick: undo },
  })
}

function Opening() {
  return (
    <div className="space-y-4" aria-busy="true">
      <p role="status" className="text-sm text-muted-foreground">
        Opening your database. A free one sleeps while nobody uses it, so this
        can take a few seconds.
      </p>
      <Skeleton className="h-20 w-full rounded-xl" />
      <Skeleton className="h-9 w-80 max-w-full rounded-lg" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Skeleton className="h-64 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    </div>
  )
}

type Badges = Partial<Record<Tab, number>>

/** The tabs don't all fit on a phone, so the one that is open is brought into sight. */
function TabStrip({ tab, badge }: { tab: Tab; badge: Badges }) {
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const open = strip.current?.querySelector("[data-state=active]")
    if (!strip.current || !open) return
    const all = strip.current.getBoundingClientRect()
    const one = open.getBoundingClientRect()
    strip.current.scrollBy({
      left: one.left + one.width / 2 - (all.left + all.width / 2),
    })
  }, [tab])
  return (
    // The padding holds the tabs' underline, which would else make this scroll up and down.
    <div ref={strip} className="no-scrollbar max-w-full overflow-x-auto pb-0.5">
      <TabsList>
        {TABS.map((item) => (
          <TabsTrigger key={item} value={item} className="px-3">
            {TAB_LABEL[item]}
            {Boolean(badge[item]) && (
              <Badge variant="secondary">{badge[item]}</Badge>
            )}
          </TabsTrigger>
        ))}
      </TabsList>
    </div>
  )
}

/** The quests in someone's database, with everything that can be done with them. */
export function QuestsView({
  overview,
  setup,
  ai,
}: {
  overview: QuestsOverview
  setup: PikaSetup
  ai: AiState
}) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const today = useToday()
  const devices = useDevices()
  const [tab, setTab] = useQueryState(
    "tab",
    parseAsStringLiteral(TABS).withDefault("today")
  )
  const [questId, setQuestId] = useQueryState("quest", parseAsString)
  const [writing, setWriting] = useState<Writing | null>(null)
  const [reward, setReward] = useState<Reward | null>(null)
  const [store] = useState(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    return createBoard({
      api,
      today: () => localDay(),
      now: () => Date.now(),
      onReward: (reward, undo) =>
        reward.finished || reward.level
          ? setReward(reward)
          : cheer(reward, undo),
      onTrouble: (message) =>
        toast.error("That didn't work", { description: message }),
      // The page then asks for a database again.
      onLost: () =>
        void queryClient.invalidateQueries(trpc.quests.overview.pathFilter()),
      later: (work, ms) => {
        clearTimeout(timer)
        timer = setTimeout(work, ms)
      },
    })
  })
  const { board, trouble, loading } = useSyncExternalStore(
    store.subscribe,
    store.state,
    () => START
  )
  const { calendar, dialog } = useCalendar(store)

  useEffect(() => {
    void store.load()
    const back = () => {
      if (document.visibilityState === "visible") store.freshen()
    }
    document.addEventListener("visibilitychange", back)
    window.addEventListener("focus", back)
    const stop = onQuestsChanged(() => void store.load())
    return () => {
      document.removeEventListener("visibilitychange", back)
      window.removeEventListener("focus", back)
      stop()
    }
  }, [store])

  const quest = board?.quests.find(({ id }) => id === questId) ?? null
  // A link can be older than what it leads to.
  const isGone = Boolean(questId && board && !loading && !quest)
  useEffect(() => {
    if (!isGone) return
    toast("That quest isn't there any more.")
    void setQuestId(null)
  }, [isGone, setQuestId])

  const shared: Quests | null =
    board && today
      ? {
          board,
          today,
          store,
          overview,
          setup,
          ai,
          devices,
          calendar,
          open: (id) => void setQuestId(id),
          write: setWriting,
          show: (tab) => void setTab(tab),
          tell: (text) => {
            tellSoon(text)
            void setTab("talk")
          },
        }
      : null

  if (!shared) {
    const { databases, place } = overview
    const others = databases.filter(
      ({ id }) => place.kind !== "ready" || id !== place.database.id
    )
    return trouble && !loading ? (
      <div className="space-y-4">
        <ErrorState
          error={new Error(trouble)}
          title="Your quests couldn't be opened"
          description={trouble}
          report={false}
          onRetry={() => void store.load()}
          retry
          actions={
            <Button asChild size="sm" variant="outline">
              <Link href="/credentials">Look at its URL</Link>
            </Button>
          }
        />
        {others.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-sm font-medium">
              Or go on with another database
            </h2>
            <DatabaseList databases={others} />
          </section>
        )}
      </div>
    ) : (
      <Opening />
    )
  }

  const { quests } = shared.board
  const open =
    dueOn(quests, today).filter(({ done }) => !done).length +
    overdue(quests, today).length
  const badge: Badges = {
    today: open,
    quests: quests.filter(({ status }) => status === "active").length,
  }
  return (
    <QuestsContext value={shared}>
      <div className="space-y-5">
        <LevelBar />
        <Tabs
          value={tab}
          onValueChange={(value) => void setTab(value as Tab)}
          className="gap-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabStrip tab={tab} badge={badge} />
            <Button
              size="sm"
              variant="outline"
              aria-haspopup="dialog"
              onClick={() => setWriting({ draft: emptyDraft() })}
            >
              <PlusIcon />
              New quest
            </Button>
          </div>
          <TabsContent value="today">
            <TodayTab />
          </TabsContent>
          <TabsContent value="quests">
            <QuestsTab />
          </TabsContent>
          <TabsContent value="timeline">
            <TimelineTab />
          </TabsContent>
          {/* It stays when another tab is opened: an answer can still be on its way. */}
          <TabsContent
            value="talk"
            forceMount
            className="data-[state=inactive]:hidden"
          >
            <TalkTab active={tab === "talk"} />
          </TabsContent>
          <TabsContent value="settings">
            <SettingsTab />
          </TabsContent>
        </Tabs>
      </div>
      <QuestSheet quest={quest} onClose={() => void setQuestId(null)} />
      <QuestForm writing={writing} onClose={() => setWriting(null)} />
      <Celebration reward={reward} onClose={() => setReward(null)} />
      {dialog}
    </QuestsContext>
  )
}
