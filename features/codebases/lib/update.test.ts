import assert from "node:assert/strict"
import { test } from "node:test"
import { factsOf } from "./read"
import { graphOf } from "./graph"
import { changesOf, folderFor, foldersOf, placeFor, startFor } from "./update"

const known = (files: Record<string, string>) =>
  Object.entries(files).map(([path, hash]) => ({ path, hash }))

test("only what is new or different has to be sent", () => {
  const before = known({ "a.ts": "1", "b.ts": "1", "src/c.ts": "1" })
  const now = known({ "a.ts": "1", "b.ts": "2", "d.ts": "1" })
  assert.deepEqual(changesOf(now, before, [""]), {
    added: ["d.ts"],
    changed: ["b.ts"],
    same: ["a.ts"],
    gone: ["src/c.ts"],
  })
  // Files that were picked one by one say nothing about the others.
  assert.deepEqual(changesOf(now, before, []).gone, [])
  assert.deepEqual(changesOf(now, before, ["src/"]).gone, ["src/c.ts"])
})

test("a file that was picked on its own goes where it belongs", () => {
  const before = known({
    "src/auth/login.ts": "1",
    "src/a/index.ts": "1",
    "src/b/index.ts": "1",
  })
  const missing = ["src/lib/db", "src/lib/mail", "old/mail", "styles/x.py"]
  assert.equal(placeFor("login.ts", before, missing), "src/auth/login.ts")
  assert.equal(placeFor("db.ts", before, missing), "src/lib/db.ts")
  assert.equal(placeFor("x.py", before, missing), "styles/x.py")
  // It could be either of them, so it is a file of its own.
  assert.equal(placeFor("index.ts", before, missing), "index.ts")
  assert.equal(placeFor("mail.ts", before, missing), "mail.ts")
  assert.equal(placeFor("new.ts", before, missing), "new.ts")
})

test("a part of a project doesn't take the place of all of it", () => {
  const before = known({
    "README.md": "1",
    "web/src/app.ts": "1",
    "web/src/lib/db.ts": "1",
    "api/src/main.py": "1",
  })
  assert.equal(startFor("src", ["app.ts", "lib/db.ts"], before), "web/src/")
  assert.equal(startFor("src", ["main.py"], before), "api/src/")
  assert.equal(startFor("web", ["src/app.ts", "new.ts"], before), "web/")
  assert.equal(startFor("shop", ["README.md", "web/src/app.ts"], before), "")
  assert.equal(startFor("other", ["x.ts"], before), "")
})

test("folders that can be left out are the ones next to each other", () => {
  const files = [
    "a/b/README.md",
    "a/b/src/x.ts",
    "a/b/src/y.ts",
    "a/b/docs/z.md",
  ]
  const folders = foldersOf(files.map((path) => ({ path })))
  assert.deepEqual(folders, [
    { folder: "a/b/src/", count: 2 },
    { folder: "", count: 1 },
    { folder: "a/b/docs/", count: 1 },
  ])
  assert.deepEqual(
    files.map((path) => folderFor(path, folders)),
    ["", "a/b/src/", "a/b/src/", "a/b/docs/"]
  )
  assert.deepEqual(foldersOf([{ path: "x.ts" }]), [{ folder: "", count: 1 }])
  assert.deepEqual(foldersOf([]), [])
})

test("files without their folders still find each other", () => {
  const map = (files: Record<string, string>) => {
    const graph = graphOf(
      Object.entries(files).map(([path, text]) => ({
        path,
        lines: 1,
        size: 1,
        hash: "",
        facts: factsOf(path, text),
      }))
    )
    return {
      links: graph.links.map(
        ([from, to]) => `${graph.files[from].path} > ${graph.files[to].path}`
      ),
      missing: graph.missing.map(({ name }) => name),
    }
  }
  const login = 'import { db } from "../lib/db"\nexport const a = db()'
  assert.deepEqual(map({ "login.ts": login }).missing, ["lib/db"])
  const db = "export const db = () => 1"
  assert.deepEqual(map({ "login.ts": login, "db.ts": db }), {
    links: ["login.ts > db.ts"],
    missing: [],
  })
  // In a project with folders, a file of the same name somewhere else is another one.
  assert.deepEqual(map({ "src/a/login.ts": login, "db.ts": db }), {
    links: [],
    missing: ["src/lib/db"],
  })
})
