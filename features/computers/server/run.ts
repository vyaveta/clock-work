import "server-only"
import { RunStoppedError } from "@/features/executions/lib/run-stopped"
import type { StepTools } from "@/features/executions/types"
import prisma from "@/lib/db"
import { ComputerTaskStatus as Status } from "@/lib/generated/prisma/enums"
import { isMissingTable } from "@/lib/missing-table"
import {
  MINUTE,
  TASK_LIMIT_MS,
  type TaskInput,
  type TaskKind,
  type TaskOutput,
} from "../protocol"
import { anyAnswers, findComputers } from "./computers"
import { thisPlace } from "./place"
import { OPEN, queueTask, TASK_ENDED_EVENT, taskId, wakeRuns } from "./tasks"

/** How long a run nobody is watching waits for a computer that is off, counted from when the run was asked for. */
export const WAIT_HOURS = 12
/** How long a computer that is on, but busy, has to get to a task. */
const CLAIM_MS = 10 * MINUTE

export type OnComputer = {
  step: StepTools
  runId: string
  nodeId: string
  scope: string
  workflowId: string
  executionId: string | null
}

/** What a run nobody is watching does about a computer that is off. */
export type Patience = {
  /** Stay in line for it until then (milliseconds since 1970). A time already past means don't wait. */
  until: number
  /**
   * Tells the owner: "waiting" when a wait starts, "skipped" when the run goes on without the computer. `again`: they
   * were told before. Returns what went wrong with it, if anything, and never throws.
   */
  alert: (stage: "waiting" | "skipped", again: boolean) => Promise<string>
}

export type Answer<K extends TaskKind> = {
  /** What went wrong with telling the owner, if anything. */
  note: string
} & (
  | { ok: true; result: TaskOutput<K>; computer: string }
  | {
      ok: false
      /** The person has no computer connected, it is off, it didn't come back in time, or see `message`. */
      why: "none" | "off" | "late" | "failed"
      message: string
    }
)

/**
 * Has a computer of the workflow's owner do something, and waits for it. Only their own: the task is put in line under
 * the owner's id, and a computer is only ever given what is in line for the account it is connected to.
 *
 * The wait is an Inngest `step.waitForEvent`, so it costs nothing while it lasts and survives restarts of the app.
 * The answer itself is in the `computer_task` table; the event only wakes the run. It takes three steps.
 */
export async function runOnComputer<K extends TaskKind>(
  on: OnComputer,
  kind: K,
  input: TaskInput<K>,
  patience?: Patience
): Promise<Answer<K>> {
  const { step, nodeId } = on
  const id = taskId(on.runId, on.scope, nodeId, kind)
  const claimMs = Math.max((patience?.until ?? 0) - Date.now(), CLAIM_MS)
  // Together, so the run already listens when a computer takes the task: even an instant answer is caught.
  const [, asked] = await Promise.all([
    step.waitForEvent(`computer-${kind}-wait-${nodeId}`, {
      event: TASK_ENDED_EVENT,
      timeout: claimMs + TASK_LIMIT_MS + MINUTE,
      if: `async.data.taskId == "${id}"`,
    }),
    step.run(`computer-${kind}-ask-${nodeId}`, () =>
      ask(id, on, kind, input, patience)
    ),
  ])
  if (asked.why)
    return { ok: false, why: asked.why, message: "", note: asked.note }

  const answer = await step.run(`computer-${kind}-result-${nodeId}`, () =>
    collect(id, on.workflowId, asked.told, patience)
  )
  if ("stopped" in answer) throw new RunStoppedError(answer.stopped)
  // Checked against the task's shape when the computer handed it in.
  return { ...answer, note: answer.note || asked.note } as Answer<K>
}

type Asked = {
  /** Set when nobody will do it. */
  why?: "none" | "off" | "failed"
  note: string
  /** The owner was told that the run waits. */
  told: boolean
}

/**
 * Puts the task in line and asks the person's computers for it. It never throws: a failed step would only surface
 * once the wait beside it is over. Instead it wakes the run and hands back the reason.
 */
async function ask<K extends TaskKind>(
  id: string,
  { workflowId, executionId }: OnComputer,
  kind: K,
  input: TaskInput<K>,
  patience?: Patience
): Promise<Asked> {
  const nobody = async (why: NonNullable<Asked["why"]>, note = "") => {
    await wakeRuns([id])
    return { why, note, told: false }
  }
  try {
    const workflow = await prisma.workFlow.findUnique({
      where: { id: workflowId },
      select: { userId: true },
    })
    const computers = workflow ? await findComputers(workflow.userId) : []
    if (!workflow || !computers.length) return await nobody("none")

    const now = Date.now()
    const patient = patience !== undefined && patience.until > now
    const open = await queueTask({
      id,
      userId: workflow.userId,
      workflowId,
      executionId,
      place: thisPlace(),
      kind,
      input,
      patient,
      claimBy: new Date(patient ? patience.until : now + CLAIM_MS),
    })
    if (!open) {
      await wakeRuns([id])
      return { note: "", told: false }
    }
    const isOn = computers.filter(({ on }) => on)
    if (await anyAnswers(isOn, "task", { patient: true }))
      return { note: "", told: false }

    if (patient)
      return { note: await patience.alert("waiting", false), told: true }
    const { count } = await prisma.computerTask.updateMany({
      where: { id, status: Status.WAITING },
      data: { status: Status.CANCELLED, finishedAt: new Date() },
    })
    // One came on and took it just now.
    if (!count) return { note: "", told: false }
    return await nobody("off", await patience?.alert("skipped", false))
  } catch (error) {
    // The app's database was not updated for this yet, so nobody can have connected a computer.
    if (isMissingTable(error)) return nobody("none")
    console.error("Could not ask someone's computer", error)
    return nobody("failed")
  }
}

/** After a wait of hours the workflow may be gone or its owner banned: why the run must not carry on, if so. */
async function whyStopped(workflowId: string) {
  const workflow = await prisma.workFlow.findUnique({
    where: { id: workflowId },
    select: { user: { select: { banned: true } } },
  })
  if (!workflow)
    return "The workflow was deleted during the wait, so the run stopped here."
  return workflow.user.banned
    ? "This workflow's owner was banned during the wait, so the run stopped here."
    : null
}

async function collect(
  id: string,
  workflowId: string,
  told: boolean,
  patience?: Patience
) {
  const stopped = await whyStopped(workflowId)
  if (stopped) return { stopped }

  // Still open: the time is up. Taken back, so that a computer that comes on later doesn't do it for nothing.
  const [open] = await prisma.computerTask.updateManyAndReturn({
    where: { id, status: { in: OPEN } },
    data: { status: Status.CANCELLED, finishedAt: new Date() },
    select: { claimedAt: true },
  })
  const failed = (message: string) =>
    ({ ok: false, why: "failed", message, note: "" }) as const
  if (open?.claimedAt) return failed("your computer did not finish in time")

  const task = await prisma.computerTask.findUnique({
    where: { id },
    select: {
      status: true,
      result: true,
      error: true,
      computer: { select: { name: true } },
    },
  })
  if (task?.status === Status.DONE && task.result) {
    const result: unknown = JSON.parse(task.result)
    return {
      ok: true,
      result,
      computer: task.computer?.name ?? "",
      note: "",
    } as const
  }
  if (task?.status === Status.FAILED)
    return failed(task.error ?? "your computer could not do it")
  const note = (await patience?.alert("skipped", told)) ?? ""
  return { ok: false, why: "late", message: "", note } as const
}
