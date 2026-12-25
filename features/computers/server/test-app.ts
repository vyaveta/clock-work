import { existsSync, readdirSync, readFileSync } from "node:fs"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import pg from "pg"
import { startTestPostgres } from "@/features/databases/server/test-postgres"
import type { WakeReason } from "../protocol"

/**
 * For tests: the app's tables in a Postgres that lives in memory, its computer API on this computer, and Inngest
 * stood in for. Nothing reaches a real database or service. Null where there is no test database.
 */
export async function startTestApp() {
  const postgres = await startTestPostgres()
  if (!postgres) return null
  const url = new URL(postgres.url)
  url.hostname = "127.0.0.1"
  // Set before anything loads lib/db.ts, which would read the real address from .env.
  process.env.DOTENV_CONFIG_PATH = "no-env-file-in-tests"
  process.env.DATABASE_URL = url.toString()

  // The database in memory mixes up what several connections send at once, so the app gets one at a time.
  const { Pool } = pg
  pg.Pool = class extends Pool {
    constructor(options?: pg.PoolConfig) {
      super({ ...options, max: 1 })
    }
  } as typeof Pool

  const client = new pg.Client({ connectionString: url.toString() })
  await client.connect()
  for (const name of readdirSync("prisma/migrations").sort()) {
    const file = `prisma/migrations/${name}/migration.sql`
    if (existsSync(file)) await client.query(readFileSync(file, "utf8"))
  }
  await client.end()

  const { default: prisma } = await import("@/lib/db")
  const { inngest } = await import("@/inngest/client")
  const { computerApi } = await import("./api")

  /** Tasks whose runs were woken, in order. */
  const woken: string[] = []
  const runs = new Set<(taskId: string) => void>()
  /** Messages sent to computers. */
  const told: { id: string; reason: WakeReason }[] = []
  const listeners = new Set<(id: string, reason: WakeReason) => void>()
  Object.assign(inngest, {
    send: async (events: { data: { taskId: string } }[]) => {
      for (const { data } of events) {
        woken.push(data.taskId)
        for (const run of runs) run(data.taskId)
      }
    },
  })
  Object.assign(inngest.realtime, {
    publish: async (
      topic: { channel: string },
      { reason }: { reason: WakeReason }
    ) => {
      const id = topic.channel.replace(/^computer:/, "")
      told.push({ id, reason })
      for (const listener of listeners) listener(id, reason)
    },
  })
  // The address holds the channel it opens, so a test can see who listens where.
  Object.assign(inngest["inngestApi"], {
    getSubscriptionToken: async (channel: string) => channel,
  })

  const server = createServer(async (incoming, outgoing) => {
    const chunks: Buffer[] = []
    for await (const chunk of incoming) chunks.push(chunk as Buffer)
    const response = await computerApi(
      incoming.url!.split("/").at(-1)!,
      new Request(`http://localhost${incoming.url}`, {
        method: "POST",
        headers: incoming.headers as Record<string, string>,
        body: Buffer.concat(chunks),
      })
    )
    outgoing.writeHead(response.status, Object.fromEntries(response.headers))
    outgoing.end(Buffer.from(await response.arrayBuffer()))
  })
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done))

  let made = 0
  return {
    prisma,
    woken,
    runs,
    told,
    listeners,
    address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    /** An account with one workflow. */
    async person(name: string) {
      const user = await prisma.user.create({
        data: { id: `user-${++made}`, name, email: `${made}@example.com` },
      })
      const workflow = await prisma.workFlow.create({
        data: { name: `${name}'s search`, userId: user.id },
      })
      return { id: user.id, workflowId: workflow.id }
    },
    async stop() {
      await new Promise((done) => server.close(done))
      await prisma.$disconnect()
      await postgres.stop()
    },
  }
}

export type TestApp = NonNullable<Awaited<ReturnType<typeof startTestApp>>>
