/** Whose computer does what: run with `npm run test:computers`. The database is real, and lives in memory. */
import assert from "node:assert/strict"
import { after, before, beforeEach, describe, it } from "node:test"
import { createCall, Refused } from "@/worker/app"
import type { LinkAnswer, NextAnswer, SocketAnswer } from "../protocol"
import { startTestApp, type TestApp } from "./test-app"

const app = await startTestApp()
const search = {
  title: "Developer",
  location: "",
  freshness: "week" as const,
  sources: ["shine" as const],
}
const listing = {
  title: "Developer",
  company: "Acme",
  location: "Pune",
  url: "https://www.shine.com/jobs/1",
  source: "shine",
}
const refused = (status: number, message?: RegExp) => (error: unknown) => {
  assert.ok(error instanceof Refused, String(error))
  assert.equal(error.status, status)
  if (message) assert.match(error.message, message)
  return true
}

describe(
  "people's own computers",
  { skip: app ? false : "No test database here" },
  () => {
    const { prisma, woken, told, address } = app as TestApp
    let computers: typeof import("./computers")
    let tasks: typeof import("./tasks")
    let anna: Awaited<ReturnType<TestApp["person"]>>
    let ben: Awaited<ReturnType<TestApp["person"]>>

    before(async () => {
      computers = await import("./computers")
      tasks = await import("./tasks")
    })
    after(() => app?.stop())
    beforeEach(async () => {
      await prisma.user.deleteMany()
      woken.length = told.length = 0
      anna = await app!.person("Anna")
      ben = await app!.person("Ben")
    })

    /** Connects a computer the way the program does, and talks to the app with its key. */
    async function connect(userId: string, name = "Laptop") {
      const { code, id } = await computers.startLink(userId)
      const about = { name, platform: "win32", version: "test" }
      const { key } = await createCall(address)<LinkAnswer>("link", {
        code,
        ...about,
      })
      const call = createCall(address, key)
      const session = `session-of-${name}`
      const next = (more: object = {}) =>
        call<NextAnswer>("next", {
          session,
          started: false,
          working: [],
          room: 2,
          live: true,
          echo: false,
          version: "test",
          ...more,
        })
      await next({ started: true, room: 0 })
      return { id, key, call, session, next }
    }

    let made = 0
    async function queue(
      { id: userId, workflowId }: { id: string; workflowId: string },
      more: Partial<Parameters<typeof tasks.queueTask>[0]> = {}
    ) {
      const id = `task-${++made}`
      await tasks.queueTask({
        id,
        userId,
        workflowId,
        executionId: null,
        place: "development",
        kind: "job-search",
        input: search,
        patient: false,
        claimBy: new Date(Date.now() + 60_000),
        ...more,
      })
      return id
    }
    const row = (id: string) =>
      prisma.computerTask.findUniqueOrThrow({ where: { id } })

    describe("one person's work never reaches another person's computer", () => {
      it("gives a task only to a computer of its owner", async () => {
        const [annas, bens] = [await connect(anna.id), await connect(ben.id)]
        const task = await queue(anna)
        assert.deepEqual((await bens.next()).tasks, [])
        assert.equal((await row(task)).status, "WAITING")
        assert.deepEqual((await annas.next()).tasks, [
          { id: task, kind: "job-search", input: search },
        ])
        assert.equal((await row(task)).computerId, annas.id)
      })

      it("takes an answer only from the computer that has the task", async () => {
        const [annas, bens] = [await connect(anna.id), await connect(ben.id)]
        const other = await connect(anna.id, "Desktop")
        const task = await queue(anna)
        await annas.next()
        const result = { outcomes: [] }
        for (const computer of [bens, other])
          await assert.rejects(
            computer.call("finish", { id: task, result }),
            refused(410)
          )
        assert.equal((await row(task)).status, "CLAIMED")
        assert.deepEqual(woken, [])
      })

      it("can't free, stop or disconnect someone else's", async () => {
        const [annas, bens] = [await connect(anna.id), await connect(ben.id)]
        const task = await queue(anna)
        await annas.next()
        await bens.call("stop", { session: annas.session })
        await bens.next()
        assert.equal((await row(task)).computerId, annas.id)
        await assert.rejects(
          computers.unlinkComputer(ben.id, annas.id),
          /not connected/
        )
        await assert.rejects(
          computers.checkComputer(ben.id, annas.id),
          /not connected/
        )
        await bens.call("unlink", {})
        assert.equal((await row(task)).computerId, annas.id)
        assert.equal((await computers.findComputers(anna.id)).length, 1)
        assert.deepEqual(await computers.findComputers(ben.id), [])
      })

      it("listens to its own channel, whatever it asks for", async () => {
        const [annas, bens] = [await connect(anna.id), await connect(ben.id)]
        const heard = async (computer: typeof annas, body: object) => {
          const { url } = await computer.call<SocketAnswer>("socket", body)
          return new URL(url!).searchParams.get("token")
        }
        assert.equal(await heard(annas, {}), `computer:${annas.id}`)
        assert.equal(await heard(bens, { id: annas.id }), `computer:${bens.id}`)
      })

      it("keeps the copies of the app that share a database apart", async () => {
        const annas = await connect(anna.id)
        const task = await queue(anna, { place: "production" })
        assert.deepEqual((await annas.next()).tasks, [])
        process.env.VERCEL_ENV = "production"
        try {
          await assert.rejects(annas.next(), refused(401))
          assert.deepEqual(await computers.findComputers(anna.id), [])
        } finally {
          delete process.env.VERCEL_ENV
        }
        assert.equal((await row(task)).status, "WAITING")
      })
    })

    describe("connecting", () => {
      it("works once, however the code is typed, and only for a while", async () => {
        const link = createCall(address)
        const about = { name: "Laptop", platform: "linux", version: "1" }
        const { code } = await computers.startLink(anna.id)
        assert.match(code, /^[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{4}$/)
        const typed = ` ${code.toLowerCase().replaceAll("-", " ")} `
        const answer = await link<LinkAnswer>("link", { code: typed, ...about })
        assert.equal(answer.account, "Anna")
        await assert.rejects(link("link", { code, ...about }), refused(400))

        const late = await computers.startLink(anna.id)
        await prisma.computer.update({
          where: { id: late.id },
          data: { codeExpiresAt: new Date(Date.now() - 1) },
        })
        await assert.rejects(
          link("link", { code: late.code, ...about }),
          refused(400, /older than 15 minutes/)
        )
        const [linked] = await computers.findComputers(anna.id)
        assert.deepEqual([linked.name, linked.platform], ["Laptop", "linux"])
      })

      it("keeps neither the code nor the key", async () => {
        const { code, id } = await computers.startLink(anna.id)
        const plain = code.replaceAll("-", "")
        assert.ok(
          !JSON.stringify(await prisma.computer.findMany()).includes(plain)
        )
        const { key } = await createCall(address)<LinkAnswer>("link", {
          code,
          name: "Laptop",
          platform: "darwin",
          version: "1",
        })
        const saved = await prisma.computer.findUniqueOrThrow({ where: { id } })
        assert.ok(!JSON.stringify(saved).includes(key))
        assert.equal(saved.codeHash, null)
      })

      it("a new code replaces the one before, and there is a limit", async () => {
        const first = await computers.startLink(anna.id)
        await computers.startLink(anna.id)
        const about = { name: "Laptop", platform: "win32", version: "1" }
        await assert.rejects(
          createCall(address)("link", { code: first.code, ...about }),
          refused(400)
        )
        for (let count = 0; count < 5; count++)
          await connect(anna.id, `Laptop ${count}`)
        await assert.rejects(computers.startLink(anna.id), /up to 5 computers/)
        await computers.startLink(ben.id)
      })

      it("refuses no key, a wrong key, a banned account and another version", async () => {
        const annas = await connect(anna.id)
        for (const key of [undefined, "wrong"])
          await assert.rejects(
            createCall(address, key)("next", {}),
            refused(401)
          )
        const old = await fetch(`${address}/api/computer/next`, {
          method: "POST",
          headers: { authorization: `Bearer ${annas.key}` },
          body: "{}",
        })
        assert.equal(old.status, 426)
        await prisma.user.update({
          where: { id: anna.id },
          data: { banned: true },
        })
        await assert.rejects(annas.next(), refused(403))
      })
    })

    describe("handing out tasks", () => {
      it("gives each task to one computer, oldest first, as many as fit", async () => {
        const [laptop, desktop] = [
          await connect(anna.id),
          await connect(anna.id, "Desktop"),
        ]
        const all = [await queue(anna), await queue(anna), await queue(anna)]
        assert.deepEqual((await laptop.next({ room: 0 })).tasks, [])
        const [one, two] = await Promise.all([laptop.next(), desktop.next()])
        const given = [...one.tasks, ...two.tasks].map(({ id }) => id)
        assert.deepEqual([...given].sort(), all)
        assert.ok(one.tasks.length <= 2 && two.tasks.length <= 2)
      })

      it("gives a task again when the answer got lost, but not forever", async () => {
        const laptop = await connect(anna.id)
        const task = await queue(anna)
        for (let time = 0; time < 3; time++)
          assert.equal((await laptop.next()).tasks[0].id, task)
        // Still busy with it: nothing changes.
        assert.deepEqual((await laptop.next({ working: [task] })).tasks, [])
        assert.equal((await row(task)).status, "CLAIMED")
        assert.deepEqual((await laptop.next()).tasks, [])
        const { status, error } = await row(task)
        assert.equal(status, "FAILED")
        assert.match(error!, /3 times/)
        assert.deepEqual(woken, [task])
      })

      it("moves on when a computer went silent in the middle of a task", async () => {
        const [laptop, desktop] = [
          await connect(anna.id),
          await connect(anna.id, "Desktop"),
        ]
        const task = await queue(anna)
        await laptop.next()
        assert.deepEqual((await desktop.next()).tasks, [])
        await prisma.computerTask.update({
          where: { id: task },
          data: { claimedAt: new Date(Date.now() - 11 * 60_000) },
        })
        assert.equal((await desktop.next()).tasks[0].id, task)
        await assert.rejects(
          laptop.call("finish", { id: task, result: { outcomes: [] } }),
          refused(410)
        )
      })

      it("leaves out what is too late, and what a stopped run asked for", async () => {
        const laptop = await connect(anna.id)
        await queue(anna, { claimBy: new Date(Date.now() - 1) })
        const run = await prisma.execution.create({
          data: {
            userId: anna.id,
            workflowId: anna.workflowId,
            inngestRunId: "run-1",
            title: "Search",
            status: "CANCELLED",
          },
        })
        const stopped = await queue(anna, { executionId: run.id })
        assert.deepEqual((await laptop.next()).tasks, [])
        assert.equal((await row(stopped)).status, "CANCELLED")
      })

      it("ends an earlier start of the program", async () => {
        const laptop = await connect(anna.id)
        const task = await queue(anna)
        await laptop.next()
        told.length = 0
        const again = await laptop.next({ started: true, session: "second-1" })
        assert.equal(again.tasks[0].id, task)
        assert.deepEqual(told, [{ id: laptop.id, reason: "check" }])
        await assert.rejects(laptop.next(), refused(409, /another window/))
      })
    })

    describe("handing in", () => {
      it("saves what was found and wakes the run, also when it is sent twice", async () => {
        const laptop = await connect(anna.id)
        const task = await queue(anna)
        await laptop.next()
        // What a JSON column would refuse: a zero character and half an emoji.
        const title = "Developer \u0000 \ud83d"
        const result = {
          outcomes: [
            {
              source: "shine",
              jobs: [
                { ...listing, title },
                { ...listing, url: "http://www.shine.com/2" },
                { ...listing, url: "javascript:alert(1)" },
                "nonsense",
              ],
            },
          ],
        }
        await laptop.call("finish", { id: task, result })
        await laptop.call("finish", { id: task, result })
        assert.deepEqual(woken, [task, task])
        const saved = await row(task)
        assert.equal(saved.status, "DONE")
        assert.deepEqual(JSON.parse(saved.result!), {
          outcomes: [{ source: "shine", jobs: [{ ...listing, title }] }],
        })
      })

      it("refuses what isn't a result, or is too large", async () => {
        const laptop = await connect(anna.id)
        const task = await queue(anna)
        await laptop.next()
        const finish = (result: unknown) =>
          laptop.call("finish", { id: task, result })
        await assert.rejects(finish({ outcomes: "all" }), refused(400))
        await assert.rejects(finish("x".repeat(4_100_000)), refused(413))
        assert.equal((await row(task)).status, "CLAIMED")
        await laptop.call("finish", { id: task, error: "no browser" })
        const { status, error } = await row(task)
        assert.deepEqual([status, error], ["FAILED", "no browser"])
      })
    })

    describe("going away", () => {
      it("ends runs that don't wait, and keeps the others in line", async () => {
        const laptop = await connect(anna.id)
        const [hurried, patient] = [
          await queue(anna),
          await queue(anna, { patient: true }),
        ]
        const bens = await queue(ben)
        await laptop.next()
        await laptop.call("stop", { session: laptop.session })
        assert.deepEqual(woken, [hurried])
        assert.match((await row(hurried)).error!, /turned off/)
        assert.equal((await row(patient)).status, "WAITING")
        assert.equal((await row(bens)).status, "WAITING")
        const [computer] = await computers.findComputers(anna.id)
        assert.equal(computer.on, false)
        // Back again: it picks up where it was.
        const back = await laptop.next({ started: true })
        assert.deepEqual(
          back.tasks.map(({ id }) => id),
          [patient]
        )
      })

      it("leaves the work to another computer that is on", async () => {
        const laptop = await connect(anna.id)
        const desktop = await connect(anna.id, "Desktop")
        const task = await queue(anna)
        await laptop.next()
        await laptop.call("stop", { session: laptop.session })
        assert.deepEqual(woken, [])
        assert.equal((await desktop.next()).tasks[0].id, task)
      })

      it("disconnecting works at once, and ends everything nobody can do", async () => {
        const laptop = await connect(anna.id)
        const task = await queue(anna, { patient: true })
        await laptop.next()
        await computers.unlinkComputer(anna.id, laptop.id)
        assert.match((await row(task)).error!, /disconnected/)
        assert.deepEqual(woken, [task])
        assert.deepEqual(told.at(-1), { id: laptop.id, reason: "check" })
        await assert.rejects(laptop.next(), refused(401))
      })
    })

    it("lets thirty computers listen at once, and the rest ask", async () => {
      await prisma.computer.createMany({
        data: Array.from({ length: 30 }, (_, index) => ({
          userId: ben.id,
          place: "development",
          tokenHash: `hash-${index}`,
          live: true,
          onlineUntil: new Date(Date.now() + 60_000),
        })),
      })
      const laptop = await connect(anna.id)
      assert.deepEqual(await laptop.call("socket", {}), { url: null })
      await prisma.computer.updateMany({
        where: { tokenHash: "hash-0" },
        data: { onlineUntil: new Date() },
      })
      assert.ok((await laptop.call<SocketAnswer>("socket", {})).url)
    })
  }
)
