import type { OpenOptions } from "./postgres"

/**
 * A real Postgres with pgvector that lives in memory, for tests. It comes with Prisma's own tools, so it is not in
 * package.json, and null is returned when it isn't there: the test is skipped then.
 */
export async function startTestPostgres() {
  const load = (name: string) => import(name).catch(() => null)
  const [lite, vector, socket] = await Promise.all([
    load("@electric-sql/pglite"),
    load("@electric-sql/pglite/vector"),
    load("@electric-sql/pglite-socket"),
  ])
  if (!lite || !vector || !socket) return null
  const db = await lite.PGlite.create({ extensions: { vector: vector.vector } })
  const server = new socket.PGLiteSocketServer({
    db,
    port: 0,
    host: "127.0.0.1",
    maxConnections: 20,
  })
  await server.start()
  const port = Number(String(server.getServerConn()).split(":").at(-1))
  return {
    /** Reads as a host on the internet; with `options` the connection goes to this computer instead. */
    url: `postgresql://postgres:postgres@db.example.com:${port}/postgres`,
    options: { tls: false, addresses: ["127.0.0.1"] } satisfies OpenOptions,
    async stop() {
      await server.stop()
      await db.close()
    },
  }
}
