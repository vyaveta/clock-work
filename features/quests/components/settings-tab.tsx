"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { DatabaseIcon } from "lucide-react"
import { parseAsBoolean, useQueryState } from "nuqs"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { listMyCalendars } from "@/features/executions/components/google-calendar/actions"
import { GoogleAccountPanel } from "@/features/google/components/google-account-panel"
import { Panel } from "@/features/learning/components/figures"
import { useTRPC } from "@/trpc/client"
import { changeDatabase } from "../client/api"
import { useQuests } from "../hooks/use-quests"
import { LIMITS, REMINDER_DEFAULTS } from "../options"
import type { Settings } from "../types"
import { DevicesPanel } from "./devices"
import { NEW_DATABASE } from "./get-ready"

/** Saves a change of the settings. It shows at once. */
function useSettings() {
  const { overview } = useQuests()
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { mutate } = useMutation(
    trpc.quests.saveSettings.mutationOptions({
      onMutate: async (settings) => {
        const key = trpc.quests.overview.queryKey()
        await queryClient.cancelQueries({ queryKey: key })
        queryClient.setQueryData(
          key,
          (before) => before && { ...before, settings }
        )
      },
      onError: (error) => {
        toast.error("That couldn't be saved", { description: error.message })
        void queryClient.invalidateQueries(trpc.quests.overview.pathFilter())
      },
    })
  )
  const { settings } = overview
  return {
    settings,
    save: (change: Partial<Settings>) => mutate({ ...settings, ...change }),
  }
}

/** While someone is still turning the wheel, nothing is saved yet. */
const SETTLED_MS = 700

function TimeField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (time: string) => void
}) {
  const [time, setTime] = useState(value)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  return (
    <Input
      type="time"
      aria-label={label}
      className="w-28"
      value={time}
      onChange={({ target }) => {
        const next = target.value
        setTime(next)
        clearTimeout(timer.current)
        if (next && next !== value)
          timer.current = setTimeout(() => onChange(next), SETTLED_MS)
      }}
      onBlur={() => {
        if (!time) setTime(value)
      }}
    />
  )
}

/** "India Standard Time", as people know it. */
function zoneName(zone: string) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: zone,
    timeZoneName: "longGeneric",
  }).formatToParts()
  return parts.find(({ type }) => type === "timeZoneName")?.value ?? zone
}

function RemindersPanel() {
  const { overview, today } = useQuests()
  const { settings, save } = useSettings()
  const { problem, canRemind } = overview
  const row = (id: "morning" | "evening", title: string, about: string) => (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0 flex-1">
        <Label htmlFor={`remind-${id}`}>{title}</Label>
        <p className="mt-0.5 text-xs text-muted-foreground">{about}</p>
      </div>
      {settings[id] && (
        <TimeField
          // Starts over when it was changed somewhere else.
          key={settings[id]}
          label={`${title}, at`}
          value={settings[id]}
          onChange={(time) => save({ [id]: time })}
        />
      )}
      <Switch
        id={`remind-${id}`}
        checked={settings[id] !== null}
        onCheckedChange={(on) =>
          save({ [id]: on ? REMINDER_DEFAULTS[id] : null })
        }
      />
    </div>
  )
  return (
    <Panel
      title="Reminders"
      hint="Only when there is something to remind you of."
    >
      <div className="space-y-4">
        {(!canRemind || problem) && (
          <p
            role="status"
            className="rounded-lg border border-destructive/40 px-3 py-2 text-sm"
          >
            {canRemind
              ? problem
              : "Reminders start once this app's own database is up to date. Whoever runs it has one migration to apply."}
          </p>
        )}
        {row("morning", "In the morning", "What the day has for you")}
        {row("evening", "In the evening", "What is still open that day")}
        <div className="flex items-center justify-between gap-4">
          <div>
            <Label htmlFor="remind-timed">At its time</Label>
            <p className="mt-0.5 text-xs text-muted-foreground">
              When a step or a routine has a time
            </p>
          </div>
          <Switch
            id="remind-timed"
            checked={settings.timed}
            onCheckedChange={(timed) => save({ timed })}
          />
        </div>
        {settings.zone && today && (
          <p className="text-xs text-muted-foreground">
            Times follow the clock of the device you used last:{" "}
            {zoneName(settings.zone)}.
          </p>
        )}
      </div>
    </Panel>
  )
}

function CalendarPanel() {
  const { settings, save } = useSettings()
  const [allowed, setAllowed] = useState(false)
  const calendars = useQuery({
    queryKey: ["life-quests-calendars"],
    queryFn: async () => {
      const { calendars, error } = await listMyCalendars()
      if (!calendars) throw new Error(error)
      return calendars.filter(({ canEdit }) => canEdit)
    },
    enabled: allowed,
    // It names someone's calendars, so it goes with the page.
    gcTime: 0,
    retry: false,
  })
  const { calendar } = settings
  const list = calendars.data ?? []
  const main = list.find(({ primary }) => primary)
  return (
    <Panel
      title="Google Calendar"
      hint="Each quest you add gets its steps and rounds in there."
    >
      <div className="space-y-4">
        <GoogleAccountPanel
          need="calendar"
          onAccess={(access) => setAllowed(access.calendar)}
        />
        {allowed && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="quests-calendar">Calendar for new quests</Label>
              <NativeSelect
                id="quests-calendar"
                className="w-full"
                disabled={!list.length}
                value={calendar?.id ?? main?.id ?? ""}
                onChange={({ target }) => {
                  const chosen = list.find(({ id }) => id === target.value)
                  save({
                    calendar:
                      chosen && !chosen.primary
                        ? { id: chosen.id, name: chosen.name }
                        : null,
                  })
                }}
              >
                {!list.length && (
                  <NativeSelectOption value={calendar?.id ?? ""}>
                    {calendar?.name ?? "Your main calendar"}
                  </NativeSelectOption>
                )}
                {list.map(({ id, name }) => (
                  <NativeSelectOption key={id} value={id}>
                    {name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <p className="text-xs text-muted-foreground">
                {calendars.error
                  ? calendars.error.message
                  : "Quests that are in a calendar already stay where they are."}
              </p>
            </div>
            <div className="flex items-start justify-between gap-4">
              <div>
                <Label htmlFor="auto-calendar">Add new quests</Label>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Every new quest goes into the calendar by itself.
                </p>
              </div>
              <Switch
                id="auto-calendar"
                checked={settings.autoCalendar}
                onCheckedChange={(autoCalendar) => save({ autoCalendar })}
              />
            </div>
          </>
        )}
      </div>
    </Panel>
  )
}

/** Keeping the quests in another database from now on. */
function MoveHome() {
  const { overview } = useQuests()
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  // In the address, so that connecting a new one can lead back to here.
  const [open, setOpen] = useQueryState(
    "move",
    parseAsBoolean.withDefault(false)
  )
  const { place, databases } = overview
  const others = databases.filter(
    ({ id }) => place.kind !== "ready" || id !== place.database.id
  )
  const [picked, setPicked] = useState<string | null>(null)
  // The one that was saved last, before another is picked.
  const other = others.find(({ id }) => id === picked) ?? others[0]
  const move = useMutation({
    mutationFn: (bring: boolean) => changeDatabase(other.id, bring),
    onSuccess: async (_, bring) => {
      await setOpen(null)
      toast.success(
        bring
          ? "Your quests moved to the other database"
          : "Your quests are in the other database from now on"
      )
      // The page starts anew with the other one.
      await queryClient.invalidateQueries(trpc.quests.overview.pathFilter())
    },
    onError: (error) =>
      toast.error("That didn't work", { description: error.message }),
  })
  if (!other) return null
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !move.isPending && void setOpen(next || null)}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          Use another one
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Use another database</DialogTitle>
          <DialogDescription>
            Bring your quests, points and the talk with Pika along, or start
            with what is in the other one.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="other-database">Database</Label>
          <NativeSelect
            id="other-database"
            className="w-full"
            value={other.id}
            onChange={({ target }) => setPicked(target.value)}
          >
            {others.map(({ id, name, address }) => (
              <NativeSelectOption key={id} value={id}>
                {name} ({address})
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            disabled={move.isPending}
            onClick={() => move.mutate(false)}
          >
            Use it as it is
          </Button>
          <Button disabled={move.isPending} onClick={() => move.mutate(true)}>
            {move.isPending && <Spinner />}
            Bring everything along
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function DatabasePanel() {
  const { overview } = useQuests()
  const { place } = overview
  if (place.kind !== "ready") return null
  const { name, address } = place.database
  return (
    <Panel
      title="Your database"
      hint="Your quests, your points and the talk with Pika are only in here."
    >
      <div className="space-y-3 text-sm">
        <div className="flex items-center gap-3">
          <DatabaseIcon
            aria-hidden
            className="size-5 shrink-0 text-muted-foreground"
          />
          <div className="min-w-0">
            <p className="truncate font-medium">{name}</p>
            <p className="truncate text-xs text-muted-foreground">{address}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <MoveHome />
          <Button asChild size="sm" variant="outline">
            <Link href={`${NEW_DATABASE}:move`}>Connect a new one</Link>
          </Button>
          <Button asChild size="sm" variant="ghost">
            <Link href="/credentials">Credentials</Link>
          </Button>
        </div>
      </div>
    </Panel>
  )
}

/** What Pika should know about someone, in their own words. */
function AboutPanel() {
  const { board, store } = useQuests()
  const [about, setAbout] = useState(board.about)
  const [saving, setSaving] = useState(false)
  const save = async () => {
    setSaving(true)
    const saved = await store.about(about.trim())
    setSaving(false)
    if (saved) toast.success("Pika knows it from now on")
  }
  return (
    <Panel
      title="What Pika should know about you"
      hint="It is kept in your database and told to the AI you talk with."
    >
      <div className="space-y-2">
        <Textarea
          aria-label="What Pika should know about you"
          value={about}
          maxLength={LIMITS.about}
          rows={5}
          placeholder="I study in the mornings and work on weekends. I'm bad with forms."
          onChange={({ target }) => setAbout(target.value)}
        />
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground tabular-nums">
            {about.length} of {LIMITS.about}
          </p>
          <Button
            size="sm"
            disabled={saving || about.trim() === board.about}
            onClick={() => void save()}
          >
            {saving && <Spinner />}
            Save
          </Button>
        </div>
      </div>
    </Panel>
  )
}

/** Reminders and the devices they ring on, the calendar, the database, and what Pika knows. */
export function SettingsTab() {
  const { board } = useQuests()
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <RemindersPanel />
        <DevicesPanel />
      </div>
      <div className="space-y-4">
        <CalendarPanel />
        {/* Starts over when Pika remembered something. */}
        <AboutPanel key={board.about} />
        <DatabasePanel />
      </div>
    </div>
  )
}
