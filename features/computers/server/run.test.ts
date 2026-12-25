/** A run and its owner's computer: run with `npm run test:computers`. The database is real, and lives in memory. */
import assert from "node:assert/strict"
import { after, before, beforeEach, describe, it } from "node:test"
import type { StepTools } from "@/features/executions/types"
import { createCall } from "@/worker/app"
import { serve } from "@/worker/serve"
import type { Outcome } from "@/worker/tasks"
import type { LinkAnswer } from "../protocol"
import type { Patience } from "./run"
import { startTestApp, type TestApp } from "./test-app"

const HOUR = 60 * 60_000
const app = await startTestApp()
const input = {
  title: "Developer",
  location: "",
  freshness: "week" as const,
  sources: ["shine" as const, "internshala" as const],
}
const job = {
  title: "Developer",
  company: "Acme",
  location: "Pune",
  url: "https://www.shine.com/jobs/1",
  source: "shine" as const,
}
const found = { outcomes: [{ source: "shine", jobs: [job] }] }

describe(
  "a run and its owner's computer",
  { skip: app ? false : "No test database here" },
  () => {
    const { prisma, address, runs, told, listeners } = app as TestApp
    let own: typeof import("@/features/executions/components/job-scraper/own-computer")
    let alerts: typeof import("@/features/executions/components/job-scraper/alerts")
    let computers: typeof import("./computers")
    let anna: Awaited<ReturnType<TestApp["person"]>>
    let ben: Awaited<ReturnType<TestApp["person"]>>
    const open: { stop: (how: { now: boolean }) => Promise<void> }[] = []

    before(async () => {
      own =
        await import("@/features/executions/components/job-scraper/own-computer")
      alerts =
        await import("@/features/executions/components/job-scraper/alerts")
      computers = await import("./computers")
    })
    after(() => app?.stop())
    beforeEach(async () => {
      await Promise.all(open.splice(0).map((one) => one.stop({ now: true })))
      await prisma.user.deleteMany()
      told.length = 0
      anna = await app!.person("Anna")
      ben = await app!.person("Ben")
    })

    async function link(userId: string, name = "Laptop") {
      const { code, id } = await computers.startLink(userId)
      const about = { name, platform: "win32", version: "test" }
      const { key } = await createCall(address)<LinkAnswer>("link", {
        code,
        ...about,
      })
      return { id, key }
    }

    /** The real program, with a connection and a search that are stood in for. */
    function turnOn(
      { id, key }: { id: string; key: string },
      perform: (task: {
        kind: string
        input: unknown
      }) => Promise<Outcome> = async () => ({ result: found })
    ) {
      const done: { kind: string; input: unknown }[] = []
      const program = serve({
        call: createCall(address, key),
        perform: (task) => {
          done.push(task)
          return perform(task)
        },
        version: "test",
        say: () => undefined,
        log: () => undefined,
        openSocket: () => {
          const socket = Object.assign(new EventTarget(), {
            readyState: WebSocket.OPEN,
            close: () => void listeners.delete(hear),
          })
          const hear = (to: string, reason: string) => {
            if (to !== id) return
            const data = JSON.stringify({ kind: "data", data: { reason } })
            socket.dispatchEvent(new MessageEvent("message", { data }))
          }
          listeners.add(hear)
          setTimeout(() => socket.dispatchEvent(new Event("open")))
          return socket as unknown as WebSocket
        },
        times: { retryMs: 20 },
      })
      program.over.catch(() => undefined)
      open.push(program)
      return { program, done }
    }

    async function until(check: () => Promise<boolean> | boolean) {
      for (let times = 0; times < 200; times++) {
        if (await check()) return
        await new Promise((resolve) => setTimeout(resolve, 20))
      }
      assert.fail("It never happened")
    }
    const isOn = async (userId: string) =>
      (await computers.findComputers(userId)).some(({ on, live }) => on && live)

    let run = 0
    /** Inngest's part: steps give back what survives being saved, and a wait ends with the event or its time. */
    function on({ workflowId }: { workflowId: string }) {
      const steps: string[] = []
      const waits: { timeout: number; expire: () => void }[] = []
      const step = {
        run: async (id: string, work: () => Promise<unknown>) => {
          steps.push(id)
          return JSON.parse(JSON.stringify(await work()))
        },
        waitForEvent: (id: string, options: { timeout: number; if: string }) =>
          new Promise((resolve) => {
            steps.push(id)
            const end = (event: unknown) => {
              runs.delete(hear)
              resolve(event)
            }
            const hear = (taskId: string) => {
              if (options.if.includes(`"${taskId}"`)) end({ taskId })
            }
            runs.add(hear)
            waits.push({ timeout: options.timeout, expire: () => end(null) })
          }),
      } as unknown as StepTools
      const place = {
        step,
        runId: `run-${++run}`,
        nodeId: "node",
        scope: "",
        workflowId,
        executionId: null,
      }
      return { place, steps, waits }
    }

    /** What the owner was told, and whether they had been told before. */
    function patient(until: number) {
      const said: [string, boolean][] = []
      const patience: Patience = {
        until,
        alert: async (stage, again) => {
          said.push([stage, again])
          return ""
        },
      }
      return { patience, said }
    }

    const errors = (search: { outcomes: { error?: string }[] }) =>
      search.outcomes.map(({ error }) => error)

    it("searches on the owner's computer, and on nobody else's", async () => {
      const annas = turnOn(await link(anna.id, "Anna's laptop"))
      const bens = turnOn(await link(ben.id, "Ben's laptop"))
      await until(async () => (await isOn(anna.id)) && (await isOn(ben.id)))
      const { place, steps } = on(anna)
      const started = Date.now()
      const search = await own.searchOnComputer(place, input)
      assert.equal(search.computer, "Anna's laptop")
      assert.deepEqual(search.outcomes, found.outcomes)
      assert.deepEqual(
        annas.done.map(({ kind, input }) => [kind, input]),
        [["job-search", input]]
      )
      assert.deepEqual(bens.done, [])
      assert.equal(steps.length, 3)
      assert.ok(Date.now() - started < 2_000, "it should start at once")
    })

    it("reads listing pages there too", async () => {
      const result = {
        descriptions: { [job.url]: "Text" },
        limited: [],
        left: 0,
      }
      turnOn(await link(anna.id), async () => ({ result }))
      await until(() => isOn(anna.id))
      assert.deepEqual(
        await own.readOnComputer(on(anna).place, [job.url]),
        result
      )
    })

    it("says what went wrong on the computer", async () => {
      turnOn(await link(anna.id), async () => ({ error: "no browser here" }))
      await until(() => isOn(anna.id))
      const search = await own.searchOnComputer(on(anna).place, input)
      assert.deepEqual(errors(search), [
        "Shine was not searched: no browser here",
        "Internshala was not searched: no browser here",
      ])
    })

    it("goes on at once without a computer, and doesn't nag about it", async () => {
      turnOn(await link(ben.id))
      await until(() => isOn(ben.id))
      const { patience, said } = patient(Date.now() + 12 * HOUR)
      const { place, steps } = on(anna)
      const search = await own.searchOnComputer(place, input, patience)
      assert.match(
        errors(search)[0]!,
        /none is connected. Connect it in Settings/
      )
      assert.deepEqual([said, steps.length], [[], 2])
      assert.equal(await prisma.computerTask.count(), 0)
    })

    it("from the Run button: doesn't wait for a computer that is off", async () => {
      const computer = await link(anna.id)
      const search = await own.searchOnComputer(on(anna).place, input)
      assert.equal(
        errors(search)[0],
        "Shine was not searched: your computer is off"
      )
      // And it isn't searched for nothing later.
      const { done } = turnOn(computer)
      await until(() => isOn(anna.id))
      assert.deepEqual(done, [])
    })

    it("on a schedule: tells once, waits, and searches when the computer is back", async () => {
      const computer = await link(anna.id)
      const { patience, said } = patient(Date.now() + 12 * HOUR)
      const { place, waits } = on(anna)
      const searching = own.searchOnComputer(place, input, patience)
      await until(() => said.length === 1)
      // Long enough for a computer that comes back in the last minute.
      assert.ok(waits[0].timeout > 12 * HOUR && waits[0].timeout < 13 * HOUR)
      turnOn(computer)
      const search = await searching
      assert.equal(search.computer, "Laptop")
      assert.deepEqual(said, [["waiting", false]])
    })

    it("on a schedule: gives up on a computer that never comes back", async () => {
      await link(anna.id)
      const { patience, said } = patient(Date.now() + 12 * HOUR)
      const { place, waits } = on(anna)
      const searching = own.searchOnComputer(place, input, patience)
      await until(() => said.length === 1)
      waits[0].expire()
      assert.match(errors(await searching)[0]!, /did not come back in time/)
      assert.deepEqual(said, [
        ["waiting", false],
        ["skipped", true],
      ])
      const [task] = await prisma.computerTask.findMany()
      assert.equal(task.status, "CANCELLED")
    })

    it("on a schedule, set not to wait: tells, and goes on", async () => {
      await link(anna.id)
      const { patience, said } = patient(0)
      const { place } = on(anna)
      const search = await own.searchOnComputer(place, input, patience)
      assert.match(errors(search)[0]!, /your computer is off/)
      assert.deepEqual(said, [["skipped", false]])
    })

    it("notices a computer that fell asleep without a word", async () => {
      const { id } = await link(anna.id)
      const soon = new Date(Date.now() + 5 * 60_000)
      await prisma.computer.update({
        where: { id },
        data: { live: true, seenAt: new Date(), onlineUntil: soon },
      })
      const started = Date.now()
      const search = await own.searchOnComputer(on(anna).place, input)
      assert.match(errors(search)[0]!, /your computer is off/)
      assert.ok(Date.now() - started < 12_000)
      // So the next run, or the next item of a loop, knows it at once.
      const again = Date.now()
      await own.searchOnComputer(on(anna).place, input)
      assert.ok(Date.now() - again < 1_000)
    })

    it("ends when the computer took the search and never finished it", async () => {
      turnOn(await link(anna.id), () => new Promise(() => undefined))
      await until(() => isOn(anna.id))
      const { place, waits } = on(anna)
      const searching = own.searchOnComputer(place, input)
      await until(
        async () =>
          (await prisma.computerTask.count({
            where: { status: "CLAIMED" },
          })) === 1
      )
      waits[0].expire()
      assert.match(errors(await searching)[0]!, /did not finish in time/)
    })

    it("stops a run whose workflow is gone, or whose owner is banned, after a wait", async () => {
      const waitAnd = async (
        person: typeof anna,
        change: () => Promise<unknown>
      ) => {
        await link(person.id)
        const { patience, said } = patient(Date.now() + HOUR)
        const { place, waits } = on(person)
        const searching = own.searchOnComputer(place, input, patience)
        await until(() => said.length === 1)
        await change()
        waits[0].expire()
        return searching
      }
      await assert.rejects(
        waitAnd(anna, () =>
          prisma.workFlow.delete({ where: { id: anna.workflowId } })
        ),
        /workflow was deleted during the wait/
      )
      await assert.rejects(
        waitAnd(ben, () =>
          prisma.user.update({ where: { id: ben.id }, data: { banned: true } })
        ),
        /owner was banned during the wait/
      )
    })

    it("asks for the same task when a step is run again", async () => {
      turnOn(await link(anna.id))
      await until(() => isOn(anna.id))
      const { place } = on(anna)
      await own.searchOnComputer(place, input)
      const search = await own.searchOnComputer(place, input)
      assert.deepEqual(search.outcomes, found.outcomes)
      assert.equal(await prisma.computerTask.count(), 1)
      // Another item of a loop is another task.
      await own.searchOnComputer({ ...place, scope: "loop:2" }, input)
      assert.equal(await prisma.computerTask.count(), 2)
    })

    it("tells the owner that their computer is off, and not the admins", async () => {
      await prisma.user.update({
        where: { id: ben.id },
        data: { role: "ADMIN" },
      })
      const alert = {
        nodeId: "node",
        executionId: null,
        stage: "waiting" as const,
        hours: 12,
      }
      await alerts.alertComputerOff({ workflowId: anna.workflowId, ...alert })
      const all = await prisma.notification.findMany()
      assert.deepEqual(
        all.map(({ userId, subject }) => [userId, subject]),
        [[anna.id, "Anna's search"]]
      )
    })

    it("works without the new tables, as before the database is updated", async () => {
      await prisma.$executeRawUnsafe(`ALTER TABLE "computer" RENAME TO "later"`)
      try {
        const search = await own.searchOnComputer(on(anna).place, input)
        assert.match(errors(search)[0]!, /none is connected/)
        assert.deepEqual(await computers.listComputers(anna.id), {
          ready: false,
          computers: [],
        })
      } finally {
        await prisma.$executeRawUnsafe(
          `ALTER TABLE "later" RENAME TO "computer"`
        )
      }
    })
  }
)
