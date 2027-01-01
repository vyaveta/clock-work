import assert from "node:assert/strict"
import { after, describe, it } from "node:test"
import {
  withPostgres,
  type Database,
} from "@/features/databases/server/postgres"
import { startTestPostgres } from "@/features/databases/server/test-postgres"
import type { Vault } from "../types"
import * as library from "./library"

const lock = (data: string) => ({ iv: "iv", data })
const vaultOf = (id: string): Vault => ({
  id,
  locks: {
    master: { ...lock("m"), salt: "s", rounds: 600_000 },
    recovery: lock("r"),
    questions: { ...lock("q"), id: "q1" },
  },
})
const entry = (id: string, version = 1, data = "locked") => ({
  id,
  version,
  ...lock(data),
})

const postgres = await startTestPostgres()

describe(
  "keeping a vault in someone's own database",
  { skip: postgres ? false : "No test database here" },
  () => {
    const inside = <T>(work: (database: Database) => Promise<T>) =>
      withPostgres(
        postgres!.url,
        (database) => library.withTables(database, work),
        postgres!.options
      )
    after(() => postgres!.stop())

    it("starts with nothing, and makes one vault for each person", async () => {
      assert.deepEqual(await inside((db) => library.readVault(db, "ada")), {
        vault: null,
        entries: [],
      })
      assert.ok(
        await inside((db) => library.insertVault(db, "ada", vaultOf("v1"), "h"))
      )
      // Never written over, also not by a second tab.
      assert.ok(
        !(await inside((db) =>
          library.insertVault(db, "ada", vaultOf("v2"), "h")
        ))
      )
      const { vault } = await inside((db) => library.readVault(db, "ada"))
      assert.deepEqual(vault, vaultOf("v1"))
    })

    it("changes locks only for who opened the vault", async () => {
      const locks = { recovery: lock("new") }
      const change = (hash: string) =>
        inside((db) => library.changeLocks(db, "ada", "v1", hash, locks))
      assert.equal(await change("other"), false)
      assert.equal(await change("h"), true)
      const { vault } = await inside((db) => library.readVault(db, "ada"))
      assert.equal(vault?.locks.recovery.data, "new")
      assert.equal(vault?.locks.master.data, "m")
    })

    it("keeps entries, and doesn't write over a newer one", async () => {
      const put = (owner: string, vault: string, one = entry("e1")) =>
        inside((db) => library.putEntry(db, owner, vault, one))
      assert.equal(await put("ada", "v1"), "saved")
      assert.equal(await put("ada", "v1"), "changed")
      assert.equal(await put("ada", "v1", entry("e1", 2, "two")), "saved")
      assert.equal(await put("ada", "v1", entry("e1", 2, "late")), "changed")
      assert.equal(await put("ada", "v1", entry("e1", 4, "ahead")), "changed")
      // Someone else's, and a vault that isn't there.
      assert.equal(await put("bob", "v1", entry("e1", 3)), "changed")
      assert.equal(await put("ada", "other", entry("e9")), "changed")
      const { entries } = await inside((db) => library.readVault(db, "ada"))
      assert.deepEqual(entries, [entry("e1", 2, "two")])
    })

    it("removes what was seen, and not what was changed since", async () => {
      const remove = (owner: string, version: number) =>
        inside((db) => library.removeEntry(db, owner, "e1", version))
      assert.equal(await remove("ada", 1), false)
      await remove("bob", 2)
      const before = await inside((db) => library.readVault(db, "ada"))
      assert.equal(before.entries.length, 1)
      assert.equal(await remove("ada", 2), true)
      assert.equal(await remove("ada", 2), true)
    })

    it("erases everything of one person", async () => {
      await inside((db) => library.insertVault(db, "bob", vaultOf("v3"), "h"))
      await inside((db) => library.removeVault(db, "ada"))
      const read = (owner: string) =>
        inside((db) => library.readVault(db, owner))
      assert.equal((await read("ada")).vault, null)
      assert.equal((await read("bob")).vault?.id, "v3")
    })
  }
)
