import "server-only"
import { createHash } from "node:crypto"
import { inngest } from "@/inngest/client"
import prisma from "@/lib/db"
import {
  ComputerTaskStatus as Status,
  ExecutionStatus,
} from "@/lib/generated/prisma/enums"
import {
  isTaskKind,
  TASK_LIMIT_MS,
  TASKS,
  type NextAnswer,
  type TaskInput,
  type TaskKind,
} from "../protocol"
import { ComputerError } from "./error"

/**
 * The line of tasks for people's own computers. A task belongs to one person and one copy of the app, and it is only
 * ever given to a computer of that person that is connected to that copy: every query here says so.
 */

/** Tells a run that its task ended. What came of it is in the table; this only wakes the run. */
export const TASK_ENDED_EVENT = "computer/task.ended"

export const OPEN: Status[] = [Status.WAITING, Status.CLAIMED]
/** A task that keeps being started and never done is given up on. */
const MAX_ATTEMPTS = 3
const HOUR = 60 * 60_000

/** The same for the same step of the same run, so a step that is run again finds the task it asked for before. */
export const taskId = (
  runId: string,
  scope: string,
  nodeId: string,
  kind: TaskKind
) =>
  createHash("sha256")
    .update(JSON.stringify([runId, scope, nodeId, kind]))
    .digest("hex")
    .slice(0, 40)

export async function wakeRuns(taskIds: string[]) {
  if (!taskIds.length) return
  await inngest.send(
    taskIds.map((taskId) => ({ name: TASK_ENDED_EVENT, data: { taskId } }))
  )
}

/** Puts a task in line. False when it was there before and is over, which only a step that is run again finds. */
export async function queueTask<K extends TaskKind>(task: {
  id: string
  userId: string
  workflowId: string
  executionId: string | null
  place: string
  kind: K
  input: TaskInput<K>
  patient: boolean
  claimBy: Date
}) {
  // Results are only kept for as long as a run may still come for them.
  await prisma.computerTask.deleteMany({
    where: {
      OR: [
        { finishedAt: { lt: new Date(Date.now() - 6 * HOUR) } },
        { createdAt: { lt: new Date(Date.now() - 48 * HOUR) } },
      ],
    },
  })
  const { count } = await prisma.computerTask.createMany({
    data: [task],
    skipDuplicates: true,
  })
  if (count) return true
  // Taken back by that same step, before it could say so.
  await prisma.computerTask.updateMany({
    where: { id: task.id, status: Status.CANCELLED },
    data: { status: Status.WAITING, finishedAt: null },
  })
  return !!(await prisma.computerTask.count({
    where: { id: task.id, status: { in: OPEN } },
  }))
}

/** Puts what a computer had taken back in line, apart from what it is still working on. */
export const putBack = (computerId: string, working: string[] = []) =>
  prisma.computerTask.updateMany({
    where: { computerId, status: Status.CLAIMED, id: { notIn: working } },
    data: { status: Status.WAITING, computerId: null, claimedAt: null },
  })

/** Ends open tasks that nobody is going to do, and tells their runs why. */
export async function giveUp(
  where: { userId: string; place: string; patient?: boolean },
  error: string
) {
  const ended = await prisma.computerTask.updateManyAndReturn({
    where: { ...where, status: { in: OPEN } },
    data: { status: Status.FAILED, error, finishedAt: new Date() },
    select: { id: true },
  })
  await wakeRuns(ended.map(({ id }) => id))
}

type Taker = { id: string; userId: string; place: string }

/** Gives a computer the oldest tasks of its owner that are waiting, as many as it has room for. */
export async function takeTasks(
  computer: Taker,
  { working, room }: { working: string[]; room: number }
): Promise<NextAnswer["tasks"]> {
  // Given to it before, but it isn't working on them: the answer got lost, or the program was started again.
  await putBack(computer.id, working)
  const mine = { userId: computer.userId, place: computer.place }
  // Another of the person's computers took it, and hasn't been heard from.
  await prisma.computerTask.updateMany({
    where: {
      ...mine,
      status: Status.CLAIMED,
      computerId: { not: computer.id },
      claimedAt: { lt: new Date(Date.now() - TASK_LIMIT_MS) },
    },
    data: { status: Status.WAITING, computerId: null, claimedAt: null },
  })
  if (!room) return []

  const waiting = await prisma.computerTask.findMany({
    where: { ...mine, status: Status.WAITING, claimBy: { gt: new Date() } },
    orderBy: { createdAt: "asc" },
    take: 20,
    select: {
      id: true,
      kind: true,
      input: true,
      attempts: true,
      executionId: true,
    },
  })
  // A run that was stopped doesn't need its task any more.
  const runs = waiting.flatMap(({ executionId }) => executionId ?? [])
  const ended = new Set(
    runs.length
      ? (
          await prisma.execution.findMany({
            where: {
              id: { in: runs },
              status: { not: ExecutionStatus.RUNNING },
            },
            select: { id: true },
          })
        ).map(({ id }) => id)
      : []
  )

  const taken: NextAnswer["tasks"] = []
  for (const { id, kind, input, attempts, executionId } of waiting) {
    if (taken.length === room) break
    // Whoever changes it from "waiting" first has it, when two computers ask at the same moment.
    const change = (
      data: Parameters<typeof prisma.computerTask.updateMany>[0]["data"]
    ) =>
      prisma.computerTask.updateMany({
        where: { id, status: Status.WAITING },
        data,
      })
    const finishedAt = new Date()
    if (executionId && ended.has(executionId)) {
      await change({ status: Status.CANCELLED, finishedAt })
    } else if (attempts >= MAX_ATTEMPTS) {
      const { count } = await change({
        status: Status.FAILED,
        error: `your computer started on it ${MAX_ATTEMPTS} times and never finished`,
        finishedAt,
      })
      if (count) await wakeRuns([id])
    } else {
      const { count } = await change({
        status: Status.CLAIMED,
        computerId: computer.id,
        claimedAt: new Date(),
        attempts: { increment: 1 },
      })
      if (count) taken.push({ id, kind, input })
    }
  }
  return taken
}

/** Saves what a computer made of a task it was given, and wakes the run. */
export async function finishTask(
  computer: Taker,
  outcome: { id: string; result?: unknown; error?: string }
) {
  const task = await prisma.computerTask.findFirst({
    where: {
      id: outcome.id,
      computerId: computer.id,
      userId: computer.userId,
      place: computer.place,
    },
    select: { kind: true, status: true },
  })
  const gone = () =>
    new ComputerError("This search isn't waiting for an answer any more.", 410)
  if (!task || !isTaskKind(task.kind)) throw gone()

  if (task.status === Status.CLAIMED) {
    const finishedAt = new Date()
    let data
    if (outcome.error !== undefined) {
      data = { status: Status.FAILED, error: outcome.error, finishedAt }
    } else {
      const read = TASKS[task.kind].output.safeParse(outcome.result)
      if (!read.success)
        throw new ComputerError("The result could not be read.", 400)
      const result = JSON.stringify(read.data)
      data = { status: Status.DONE, result, finishedAt }
    }
    const { count } = await prisma.computerTask.updateMany({
      where: {
        id: outcome.id,
        computerId: computer.id,
        status: Status.CLAIMED,
      },
      data,
    })
    if (!count) throw gone()
  } else if (task.status !== Status.DONE && task.status !== Status.FAILED) {
    throw gone()
  }
  // Also when it was saved before: the computer sends it again when it didn't hear that this worked.
  await wakeRuns([outcome.id])
}
