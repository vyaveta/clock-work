"use client"

import { useState, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import {
  useIsMutating,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query"
import {
  CalendarPlusIcon,
  ExternalLinkIcon,
  RefreshCwIcon,
  Trash2Icon,
  UnlinkIcon,
} from "lucide-react"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { CredentialSelect } from "@/features/credentials/components/credential-select"
import { useTRPC } from "@/trpc/client"
import { addDays } from "../lib/dates"
import { studyCalendar } from "../lib/ics"
import { ROADMAP_LIMITS } from "../lib/roadmap"
import { dailyGoal, forecast, milestones } from "../lib/schedule"
import { PLAN_LIMITS } from "../options"
import type { ActivityDay, LearningPlan } from "../types"
import { AiPicker, useLearningAi } from "./ai-picker"
import { learningPost } from "./api"
import { Panel } from "./figures"
import { saving, type Keep } from "./use-plan"
import { dropVideo } from "./video-session"

type Props = {
  plan: LearningPlan
  activity: ActivityDay[]
  today: string
  keep: Keep
}

/** Notion, targets, the calendar, the AI and the plan itself. */
export function SettingsTab(props: Props) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <NotionPanel {...props} />
      <div className="space-y-4">
        <TargetsPanel {...props} />
        <CalendarPanel {...props} />
      </div>
      <AiPanel {...props} />
      <PlanPanel {...props} />
    </div>
  )
}

type SyncResponse = {
  plan: LearningPlan
  created: number
  pushed: number
  pulled: number
  imported: number
  remaining: number
  warnings: string[]
}

function NotionPanel({ plan, today, keep }: Props) {
  const trpc = useTRPC()
  const [credentialId, setCredentialId] = useState("")
  const [page, setPage] = useState("")
  const [left, setLeft] = useState(0)
  const [warnings, setWarnings] = useState<string[]>([])

  const mutationKey = ["learning-sync", plan.id]
  const syncing = useIsMutating({ mutationKey }) > 0
  const sync = useMutation({
    mutationKey,
    mutationFn: async () => {
      const totals = { created: 0, pushed: 0, pulled: 0, imported: 0 }
      const notes = new Set<string>()
      // Each round writes a batch of rows; a large plan takes a few.
      for (let round = 0; round < 30; round++) {
        const result = await learningPost<SyncResponse>("notion", {
          action: "sync",
          planId: plan.id,
          today,
        })
        keep(result.plan)
        totals.created += result.created
        totals.pushed += result.pushed
        totals.pulled += result.pulled
        totals.imported += result.imported
        result.warnings.forEach((warning) => notes.add(warning))
        setLeft(result.remaining)
        // Rows brought in from Notion get their topic ids on the round after.
        if (!result.remaining && !result.imported) break
      }
      return { totals, warnings: [...notes] }
    },
    onSuccess: ({ totals, warnings: found }) => {
      setWarnings(found)
      const parts = [
        totals.created && `${totals.created} rows added`,
        totals.pushed && `${totals.pushed} updated in Notion`,
        totals.pulled && `${totals.pulled} changed from Notion`,
        totals.imported && `${totals.imported} new topics from Notion`,
      ].filter(Boolean)
      toast.success("In sync with Notion", {
        description: parts.join(", ") || "Nothing had changed.",
      })
    },
    onError: (error) => {
      toast.error("Could not sync with Notion", { description: error.message })
    },
    onSettled: () => setLeft(0),
  })

  const connect = useMutation({
    mutationFn: () =>
      learningPost<{ plan: LearningPlan }>("notion", {
        action: "connect",
        planId: plan.id,
        credentialId,
        page,
      }),
    onSuccess: ({ plan: next }) => {
      keep(next)
      sync.mutate()
    },
    onError: (error) => {
      toast.error("Could not connect to Notion", { description: error.message })
    },
  })
  const autoSync = useMutation(
    trpc.learning.setAutoSync.mutationOptions(
      saving(keep, "Could not change that")
    )
  )
  const disconnect = useMutation(
    trpc.learning.disconnectNotion.mutationOptions(
      saving(keep, "Could not disconnect")
    )
  )

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (credentialId && page.trim()) connect.mutate()
  }

  if (!plan.notion)
    return (
      <Panel
        title="Notion"
        hint="The plan becomes a database: a row per topic with status, dates and notes, kept in step both ways."
      >
        <form onSubmit={submit} className="space-y-3">
          <CredentialSelect
            type="NOTION"
            enabled
            value={credentialId}
            onChange={setCredentialId}
          />
          <div className="space-y-1.5">
            <Label htmlFor="notion-page">Notion page to put it in</Label>
            <Input
              id="notion-page"
              value={page}
              onChange={(event) => setPage(event.target.value)}
              placeholder="https://www.notion.so/My-learning-…"
              autoComplete="off"
            />
            <p className="text-xs text-muted-foreground">
              In Notion, open the page, choose ••• → Connections and add your
              integration, then ••• → Copy link.
            </p>
          </div>
          <Button
            type="submit"
            disabled={
              !credentialId || !page.trim() || connect.isPending || !today
            }
          >
            {connect.isPending && <Spinner />}
            Connect and sync
          </Button>
        </form>
      </Panel>
    )

  return (
    <Panel
      title="Notion"
      hint={
        plan.notion.lastSyncedAt
          ? `Last synced ${new Date(plan.notion.lastSyncedAt).toLocaleString()}`
          : "Connected, not synced yet"
      }
      action={
        <Button variant="outline" size="sm" asChild>
          <a href={plan.notion.url} target="_blank" rel="noreferrer">
            <ExternalLinkIcon />
            Open in Notion
          </a>
        </Button>
      }
    >
      <div className="space-y-4">
        <label className="flex items-center justify-between gap-3">
          <span>
            <span className="block text-sm font-medium">
              Send changes as you make them
            </span>
            <span className="block text-xs text-muted-foreground">
              Changes made in Notion come in when you press Sync.
            </span>
          </span>
          <Switch
            checked={plan.notion.autoSync}
            disabled={autoSync.isPending}
            onCheckedChange={(checked) =>
              autoSync.mutate({ planId: plan.id, autoSync: checked })
            }
          />
        </label>
        {warnings.length > 0 && (
          <ul className="space-y-1 rounded-lg border border-chart-3/50 p-3 text-xs">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => sync.mutate()} disabled={syncing || !today}>
            {syncing ? <Spinner /> : <RefreshCwIcon />}
            {syncing
              ? left
                ? `Syncing, ${left} to go`
                : "Syncing…"
              : "Sync now"}
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" disabled={syncing}>
                <UnlinkIcon />
                Disconnect
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Disconnect from Notion?</AlertDialogTitle>
                <AlertDialogDescription>
                  The database stays in Notion but is no longer updated.
                  Connecting again makes a new one.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Stay connected</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => disconnect.mutate({ planId: plan.id })}
                >
                  Disconnect
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>
    </Panel>
  )
}

function TargetsPanel({ plan, today, keep }: Props) {
  const trpc = useTRPC()
  const [hours, setHours] = useState(String(plan.targets.weeklyHours))
  const [date, setDate] = useState(plan.targets.date ?? "")
  const update = useMutation(
    trpc.learning.updateTargets.mutationOptions(
      saving(keep, "Could not save the targets")
    )
  )
  const weekly = Number(hours)
  const valid = weekly >= PLAN_LIMITS.minHours && weekly <= PLAN_LIMITS.maxHours

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!valid || !today) return
    update.mutate(
      { planId: plan.id, weeklyHours: weekly, date: date || null, today },
      {
        onSuccess: () =>
          toast.success("Targets saved", {
            description: "Module dates were set again from today.",
          }),
      }
    )
  }

  return (
    <Panel
      title="Targets"
      hint="Saving spreads the module dates over the time you have"
    >
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="target-hours">Hours a week</Label>
          <Input
            id="target-hours"
            type="number"
            min={PLAN_LIMITS.minHours}
            max={PLAN_LIMITS.maxHours}
            step={0.5}
            value={hours}
            onChange={(event) => setHours(event.target.value)}
            className="w-28"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="target-date">Finish by</Label>
          <Input
            id="target-date"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </div>
        <Button type="submit" disabled={!valid || update.isPending || !today}>
          Save targets
        </Button>
      </form>
    </Panel>
  )
}

function CalendarPanel({ plan, activity, today }: Props) {
  const [time, setTime] = useState("19:00")

  const download = () => {
    const outlook = forecast(plan, activity, today)
    const until =
      plan.targets.date && plan.targets.date >= today
        ? plan.targets.date
        : (outlook.plannedFinish ?? addDays(today, 29))
    const file = studyCalendar({
      planId: plan.id,
      title: plan.title,
      time,
      dailyMinutes: dailyGoal(plan.targets.weeklyHours),
      from: today,
      until,
      milestones: milestones(plan, today).flatMap((step) =>
        !step.done && step.due && step.due >= today
          ? [{ title: step.title, date: step.due }]
          : []
      ),
    })
    const url = URL.createObjectURL(new Blob([file], { type: "text/calendar" }))
    const link = document.createElement("a")
    link.href = url
    link.download = `${plan.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "study-plan"}.ics`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <Panel
      title="Study calendar"
      hint="A daily study block with a reminder, and the module dates, for any calendar app"
    >
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="study-time">Study at</Label>
          <Input
            id="study-time"
            type="time"
            value={time}
            onChange={(event) => setTime(event.target.value)}
          />
        </div>
        <Button variant="outline" onClick={download} disabled={!today || !time}>
          <CalendarPlusIcon />
          Download .ics
        </Button>
      </div>
    </Panel>
  )
}

function AiPanel({ plan, keep }: Props) {
  const trpc = useTRPC()
  const ai = useLearningAi(plan.ai)
  const update = useMutation(
    trpc.learning.updateAi.mutationOptions(
      saving(keep, "Could not change the AI")
    )
  )
  const changed =
    ai.settings &&
    (ai.settings.provider !== plan.ai.provider ||
      ai.settings.model !== plan.ai.model ||
      ai.settings.credentialId !== plan.ai.credentialId)

  return (
    <Panel
      title="AI"
      hint="Writes the lessons and quizzes, checks your explanations and answers questions"
      className="lg:col-span-2"
    >
      <div className="space-y-3">
        <AiPicker ai={ai} idPrefix="plan-ai" />
        <Button
          variant="outline"
          disabled={!changed || update.isPending}
          onClick={() =>
            ai.settings &&
            update.mutate(
              { planId: plan.id, ai: ai.settings },
              {
                onSuccess: () => {
                  ai.remember()
                  toast.success("This plan now uses that AI")
                },
              }
            )
          }
        >
          Use this AI
        </Button>
      </div>
    </Panel>
  )
}

function PlanPanel({ plan, keep }: Props) {
  const trpc = useTRPC()
  const router = useRouter()
  const queryClient = useQueryClient()
  const [title, setTitle] = useState(plan.title)
  const rename = useMutation(
    trpc.learning.rename.mutationOptions(saving(keep, "Could not rename it"))
  )
  const remove = useMutation(
    trpc.learning.delete.mutationOptions({
      onSuccess: () => {
        dropVideo(plan.id)
        void queryClient.invalidateQueries(trpc.learning.list.queryFilter())
        toast.success("Plan deleted")
        router.push("/campaigns/learning")
      },
      onError: (error) => {
        toast.error("Could not delete the plan", { description: error.message })
      },
    })
  )

  return (
    <Panel
      title="Plan"
      hint={`Learning: ${plan.subject}`}
      className="lg:col-span-2"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            if (title.trim())
              rename.mutate({ planId: plan.id, title: title.trim() })
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="plan-title">Name</Label>
            <Input
              id="plan-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={ROADMAP_LIMITS.title}
              className="w-72 max-w-full"
            />
          </div>
          <Button
            type="submit"
            variant="outline"
            disabled={
              !title.trim() || title.trim() === plan.title || rename.isPending
            }
          >
            Rename
          </Button>
        </form>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="destructive" disabled={remove.isPending}>
              <Trash2Icon />
              Delete plan
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete “{plan.title}”?</AlertDialogTitle>
              <AlertDialogDescription>
                Every topic, lesson, note and score in it is deleted and
                can&apos;t be brought back. A Notion database made from it stays
                in Notion.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep it</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() => remove.mutate({ planId: plan.id })}
              >
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </Panel>
  )
}
