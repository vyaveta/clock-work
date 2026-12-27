/** Who can open and change what: run with `npm run test:sidebar`. The database is real, and lives in memory. */
import "./test-icons"
import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { after, before, beforeEach, describe, it } from "node:test"
import { TRPCError } from "@trpc/server"
import {
  startTestApp,
  type TestApp,
} from "@/features/computers/server/test-app"
import { AWAY, movePage, placeOf, setFavourite } from "../lib/layout"

const app = await startTestApp()
// Made up: payments are never asked for anything here, but don't load without one.
process.env.POLAR_ACCESS_TOKEN = "made-up"
Object.assign(createRequire(import.meta.url)("next/headers"), {
  headers: async () => new Headers(),
})

const code = (wanted: string) => (error: unknown) => {
  assert.ok(error instanceof TRPCError, String(error))
  assert.equal(error.code, wanted)
  return true
}

describe(
  "sidebars and hidden pages",
  { skip: app ? false : "No test database here" },
  () => {
    const { prisma } = app as TestApp
    let sidebar: typeof import("./sidebar")
    let access: typeof import("@/lib/page-access")
    let router: typeof import("@/trpc/routers/_app").appRouter
    let anna: string
    let admin: string
    /** Who is signed in. */
    let user: string | null

    const caller = () => router.createCaller({ session: null })
    const hide = async (...pages: string[]) => {
      user = admin
      for (const page of pages)
        await caller().pages.setHidden({ page, hidden: true })
    }
    const show = async (page: string) => {
      user = admin
      await caller().pages.setHidden({ page, hidden: false })
    }

    before(async () => {
      const { auth } = await import("@/lib/auth")
      Object.assign(auth, {
        api: { getSession: async () => user && { user: { id: user } } },
      })
      sidebar = await import("./sidebar")
      access = await import("@/lib/page-access")
      router = (await import("@/trpc/routers/_app")).appRouter
    })
    after(() => app?.stop())
    beforeEach(async () => {
      await prisma.hiddenPage.deleteMany()
      await prisma.user.deleteMany()
      anna = (await app!.person("Anna")).id
      admin = (await app!.person("Admin")).id
      await prisma.user.update({
        where: { id: admin },
        data: { role: "ADMIN" },
      })
      user = null
    })

    it("lets only an admin hide pages, or see which are hidden", async () => {
      const attempt = () =>
        caller().pages.setHidden({ page: "/assets", hidden: true })
      await assert.rejects(attempt, code("UNAUTHORIZED"))
      user = anna
      await assert.rejects(attempt, code("FORBIDDEN"))
      await assert.rejects(() => caller().pages.hidden(), code("FORBIDDEN"))
      assert.equal(await prisma.hiddenPage.count(), 0)
      user = admin
      await attempt()
      // Twice is fine.
      await attempt()
      assert.deepEqual(await caller().pages.hidden(), ["/assets"])
    })

    it("refuses to hide what people can't do without", async () => {
      user = admin
      for (const page of [
        "/settings",
        "/profile",
        "/billing",
        "/admin",
        "/admin/pages",
        "/signin",
        "/",
        "/browser",
      ])
        await assert.rejects(
          () => caller().pages.setHidden({ page, hidden: true }),
          code("BAD_REQUEST"),
          page
        )
    })

    it("closes a hidden page to everyone but admins, at once", async () => {
      user = anna
      await caller().feedback.mine()
      await hide("/assets", "/feedback", "/campaigns/learning")
      user = anna
      await assert.rejects(() => caller().feedback.mine(), code("FORBIDDEN"))
      assert.equal(
        await access.isClosedTo(anna, "/campaigns/learning/files"),
        true
      )
      assert.equal(await access.isClosedTo(anna, "/workflows"), false)
      assert.equal(await access.isClosedTo(admin, "/assets"), false)
      const refused = await access.refuseHidden(anna, "/assets")
      assert.equal(refused?.status, 403)
      assert.equal(await access.refuseHidden(admin, "/assets"), null)
      // What two pages use is there while one of them is.
      assert.equal(
        await access.isClosedTo(anna, "/assets", "/workflows"),
        false
      )
      await show("/assets")
      assert.equal(await access.refuseHidden(anna, "/assets"), null)
    })

    it("closes a role that was taken away with it", async () => {
      await hide("/assets")
      await prisma.user.update({ where: { id: admin }, data: { role: "USER" } })
      assert.equal(await access.isClosedTo(admin, "/assets"), true)
    })

    it("keeps each person's own sidebar", async () => {
      const { layout } = await sidebar.sidebarOf(anna)
      const own = movePage(
        setFavourite(layout, "/emails", true),
        "/assets",
        AWAY
      )
      await sidebar.saveLayout(anna, own)
      const now = await sidebar.sidebarOf(anna)
      assert.deepEqual(now.layout, own)
      assert.equal(now.isOwn, true)
      assert.equal((await sidebar.sidebarOf(admin)).isOwn, false)

      await sidebar.startFrom(anna, "learning")
      const again = await sidebar.sidebarOf(anna)
      assert.equal(again.isOwn, false)
      assert.equal(again.focus, "learning")
      assert.deepEqual(again.layout.favourites, ["/emails"])
    })

    it("marks a favourite without leaving the template", async () => {
      await sidebar.startFrom(anna, "jobs")
      await sidebar.saveFavourite(anna, "/assets", true)
      const now = await sidebar.sidebarOf(anna)
      assert.deepEqual(now.layout.favourites, ["/assets"])
      assert.equal(now.isOwn, false)
      assert.equal(now.focus, "jobs")
      await sidebar.saveFavourite(anna, "/admin", true)
      await sidebar.saveFavourite(anna, "/nowhere", true)
      await sidebar.saveFavourite(anna, "/assets", false)
      assert.deepEqual((await sidebar.sidebarOf(anna)).layout.favourites, [])
    })

    it("gives a page back to where each person had it", async () => {
      const { layout } = await sidebar.sidebarOf(anna)
      const own = movePage(
        setFavourite(layout, "/assets", true),
        "/assets",
        "campaigns"
      )
      await sidebar.saveLayout(anna, own)
      await hide("/assets")
      const seen = await sidebar.sidebarOf(anna)
      assert.equal(placeOf(seen.layout, "/assets"), null)
      assert.deepEqual(seen.layout.favourites, [])
      // An admin still has it.
      assert.ok(placeOf((await sidebar.sidebarOf(admin)).layout, "/assets"))
      // They can't get at it by saving it themselves either.
      await sidebar.saveFavourite(anna, "/assets", true)
      await sidebar.saveLayout(anna, setFavourite(seen.layout, "/emails", true))
      assert.equal(
        placeOf((await sidebar.sidebarOf(anna)).layout, "/assets"),
        null
      )

      await show("/assets")
      const back = (await sidebar.sidebarOf(anna)).layout
      assert.deepEqual(back.sections, own.sections)
      assert.deepEqual([...back.favourites].sort(), ["/assets", "/emails"])
    })

    // Last, as it takes the tables apart.
    it("goes on as before while the migration hasn't run", async () => {
      await prisma.$executeRawUnsafe(`DROP TABLE "hidden_page"`)
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "user_focus" DROP COLUMN "sidebar"`
      )
      const { error } = console
      console.error = () => {}
      try {
        await sidebar.startFrom(anna, "learning")
        const now = await sidebar.sidebarOf(anna)
        assert.equal(now.focus, "learning")
        assert.deepEqual(now.hidden, [])
        assert.equal(await access.isClosedTo(anna, "/assets"), false)
        await assert.rejects(() => sidebar.saveFavourite(anna, "/assets", true))
      } finally {
        console.error = error
      }
    })
  }
)
