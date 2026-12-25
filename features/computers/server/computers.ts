import "server-only"
import { createHash, randomBytes, randomInt } from "node:crypto"
import prisma from "@/lib/db"
import { isMissingTable } from "@/lib/missing-table"
import {
  CHECK_MS,
  CODE_LENGTH,
  CODE_LETTERS,
  CODE_MINUTES,
  GRACE_MS,
  MAX_COMPUTERS,
  MINUTE,
  readCode,
  showCode,
  type LinkAnswer,
  type NextAnswer,
  type NextRequest,
} from "../protocol"
import { ComputerError } from "./error"
import { tell } from "./live"
import { thisPlace } from "./place"
import { giveUp, putBack, takeTasks } from "./tasks"

/**
 * The computers people connected to their account. Each has a key of its own, made here once and kept only as a
 * hash, so one computer can be disconnected without touching the others.
 */

const hashOf = (secret: string) =>
  createHash("sha256").update(secret).digest("hex")

const isLinked = { tokenHash: { not: null } }

export type OwnComputer = Awaited<ReturnType<typeof findComputers>>[number]

/** Someone's connected computers. `on`: it asked for work when it said it would. */
export async function findComputers(userId: string) {
  const now = new Date()
  const computers = await prisma.computer.findMany({
    where: { userId, place: thisPlace(), ...isLinked },
    orderBy: { linkedAt: "asc" },
    select: {
      id: true,
      name: true,
      platform: true,
      version: true,
      live: true,
      linkedAt: true,
      seenAt: true,
      onlineUntil: true,
    },
  })
  return computers.map(
    ({ name, platform, version, onlineUntil, ...computer }) => ({
      ...computer,
      // Known since it was connected.
      name: name ?? "My computer",
      platform: platform ?? "",
      version: version ?? "",
      on: onlineUntil !== null && onlineUntil > now,
    })
  )
}

/** For Settings. `ready` is false while the database was not updated for this yet; the rest of the page still works. */
export async function listComputers(userId: string) {
  try {
    return { ready: true, computers: await findComputers(userId) }
  } catch (error) {
    if (!isMissingTable(error)) throw error
    return { ready: false, computers: [] }
  }
}

/** Makes a code to connect one more computer with. A new code replaces the one before. */
export async function startLink(userId: string) {
  const place = thisPlace()
  const linked = await prisma.computer.count({
    where: { userId, place, ...isLinked },
  })
  if (linked >= MAX_COMPUTERS)
    throw new ComputerError(
      `You can connect up to ${MAX_COMPUTERS} computers. Disconnect one that you don't use any more.`,
      400
    )
  const code = Array.from(
    { length: CODE_LENGTH },
    () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]
  ).join("")
  const codeExpiresAt = new Date(Date.now() + CODE_MINUTES * MINUTE)
  await prisma.computer.deleteMany({
    where: { userId, place, tokenHash: null },
  })
  const { id } = await prisma.computer.create({
    data: { userId, place, codeHash: hashOf(code), codeExpiresAt },
    select: { id: true },
  })
  return { id, code: showCode(code), expiresAt: codeExpiresAt }
}

/** Connects a computer to the account its code was made for, and gives it its key. */
export async function linkComputer(info: {
  code: string
  name: string
  platform: string
  version: string
}): Promise<LinkAnswer> {
  const { code, ...about } = info
  const key = randomBytes(32).toString("base64url")
  // In one go, so that a code can't be used twice, not even at the same moment.
  const [computer] = await prisma.computer.updateManyAndReturn({
    where: {
      codeHash: hashOf(readCode(code)),
      codeExpiresAt: { gt: new Date() },
      place: thisPlace(),
      user: { banned: false },
    },
    data: {
      ...about,
      codeHash: null,
      codeExpiresAt: null,
      tokenHash: hashOf(key),
      linkedAt: new Date(),
    },
    select: { user: { select: { name: true } } },
  })
  if (!computer)
    throw new ComputerError(
      `This code is wrong, was used before, or is older than ${CODE_MINUTES} minutes. Make a new one in Clock Work, under Settings, Your computers.`,
      400
    )
  return { key, account: computer.user.name }
}

/** The computer that sent a request, by its key. */
export async function computerOf(request: Request) {
  const key = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1]
  const computer = key
    ? await prisma.computer.findUnique({
        where: { tokenHash: hashOf(key), place: thisPlace() },
        select: {
          id: true,
          userId: true,
          place: true,
          user: { select: { banned: true } },
        },
      })
    : null
  if (!computer)
    throw new ComputerError(
      "This computer is not connected to an account any more.",
      401
    )
  if (computer.user.banned)
    throw new ComputerError("This account can't run anything right now.", 403)
  return computer
}
type Known = Awaited<ReturnType<typeof computerOf>>

/** A computer asks for work. That is also how the app knows that it is on. */
export async function nextTasks(
  computer: Known,
  { session, started, working, room, live, echo, version }: NextRequest
): Promise<NextAnswer> {
  const againInMs = live ? CHECK_MS.live : CHECK_MS.slow
  const now = Date.now()
  const { count } = await prisma.computer.updateMany({
    // The latest start counts. An earlier one, still open in another window, is told to stop.
    where: { id: computer.id, ...(started ? {} : { session }) },
    data: {
      session,
      live,
      version,
      seenAt: new Date(now),
      onlineUntil: new Date(now + againInMs + GRACE_MS),
    },
  })
  if (!count)
    throw new ComputerError(
      "It was started again in another window, so this one stops.",
      409
    )
  const tasks = await takeTasks(computer, { working, room })
  if (echo) await tell(computer.id, "echo")
  // An earlier start hears this too, asks, and learns that it is over.
  if (started) await tell(computer.id, "check")
  return { tasks, againInMs }
}

/** The program is being closed: what it had taken goes back in line, and runs that don't wait for it go on. */
export async function stopComputer(computer: Known, session: string) {
  const { count } = await prisma.computer.updateMany({
    where: { id: computer.id, session },
    data: { onlineUntil: new Date(), live: false },
  })
  if (!count) return
  await putBack(computer.id)
  await endIfAllOff(
    computer.userId,
    "your computer was turned off before it was done"
  )
}

async function endIfAllOff(userId: string, why: string) {
  const computers = await findComputers(userId)
  if (computers.some(({ on }) => on)) return
  const mine = { userId, place: thisPlace() }
  // With no computer left at all, waiting for one makes no sense either.
  await giveUp(computers.length ? { ...mine, patient: false } : mine, why)
}

/**
 * Asks computers that should be on whether they are, and waits until one of them answers. One that hears of new
 * work at once answers within a second. One that doesn't is only heard from at its next check.
 */
export async function anyAnswers(
  computers: Pick<OwnComputer, "id" | "seenAt" | "live">[],
  reason: "task" | "check",
  { patient }: { patient: boolean }
) {
  if (!computers.length) return false
  const before = computers.map(({ id, seenAt }) => ({ id, seenAt }))
  await Promise.all(before.map(({ id }) => tell(id, reason)))
  const slow = computers.some(({ live }) => !live)
  const waitMs = slow && patient ? CHECK_MS.slow + GRACE_MS : 8_000
  const started = Date.now()
  while (Date.now() - started < waitMs) {
    await new Promise((resolve) =>
      setTimeout(resolve, Date.now() - started < 8_000 ? 250 : 1_500)
    )
    const answered = await prisma.computer.findFirst({
      where: {
        OR: before.map(({ id, seenAt }) => ({ id, seenAt: { not: seenAt } })),
      },
      select: { id: true },
    })
    if (answered) return true
  }
  // Asleep, or without internet: off from now on, until they ask again.
  if (!slow || patient)
    await prisma.computer.updateMany({
      where: { OR: before },
      data: { onlineUntil: new Date() },
    })
  return false
}

async function ownComputer(userId: string, id: string) {
  const computer = await prisma.computer.findFirst({
    where: { id, userId, place: thisPlace(), ...isLinked },
    select: { id: true, seenAt: true, live: true },
  })
  if (!computer) throw new ComputerError("That computer is not connected.", 404)
  return computer
}

/** Settings asks whether a computer answers. `slow`: it may be on all the same, and only asks every now and then. */
export async function checkComputer(userId: string, id: string) {
  const computer = await ownComputer(userId, id)
  const answers = await anyAnswers([computer], "check", { patient: false })
  return { answers, slow: !answers && !computer.live }
}

/** Disconnects a computer. Its key stops working at once. */
export async function unlinkComputer(userId: string, id: string) {
  const computer = await ownComputer(userId, id)
  await putBack(computer.id)
  await prisma.computer.deleteMany({ where: { id: computer.id, userId } })
  await endIfAllOff(userId, "your computer was disconnected")
  // It asks for work, learns that it was disconnected, and stops.
  await tell(computer.id, "check")
}

/**
 * Inngest's free plan has 50 open connections, and the editor uses them too, to show runs as they happen. So only
 * this many computers listen at a time. The others ask for work every 45 seconds instead.
 */
const MAX_LISTENERS = 30

export async function roomForListener(computerId: string) {
  const listening = await prisma.computer.count({
    where: {
      id: { not: computerId },
      place: thisPlace(),
      live: true,
      onlineUntil: { gt: new Date() },
    },
  })
  return listening < MAX_LISTENERS
}
