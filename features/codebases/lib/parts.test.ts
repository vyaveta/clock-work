import assert from "node:assert/strict"
import { test } from "node:test"
import { graphOf, type Graph } from "./graph"
import {
  orderOf,
  placeColumns,
  placeRows,
  rowsOf,
  strongest,
  type Link,
  type Size,
} from "./layout"
import {
  arrowsOf,
  filesIn,
  insideOf,
  labelOf,
  partsOf,
  sizeOf,
  usersOf,
} from "./parts"
import { factsOf } from "./read"

const map = (files: Record<string, string>) =>
  graphOf(
    Object.entries(files).map(([path, source]) => ({
      path,
      facts: factsOf(path, source),
      lines: source.split("\n").length,
      size: source.length,
      hash: path,
    }))
  )
/** Files with so many lines each. */
const project = (files: Record<string, number>) =>
  map(
    Object.fromEntries(
      Object.entries(files).map(([path, lines]) => [
        path,
        "a()\n".repeat(lines),
      ])
    )
  )
const ids = (graph: Graph, within?: string) =>
  partsOf(graph, within).map(({ id }) => id)
const many = (folder: string, count: number, lines = 50) =>
  Object.fromEntries(
    Array.from({ length: count }, (_, index) => [
      `${folder}f${index}.ts`,
      lines,
    ])
  )

test("a few files are a box each", () => {
  const graph = project({
    "src/a.ts": 10,
    "src/b.ts": 20,
    "src/c.test.ts": 5,
    "README.md": 3,
  })
  assert.deepEqual(ids(graph), ["src/b.ts", "src/a.ts"])
  assert.deepEqual(
    partsOf(graph).map(({ name }) => name),
    ["b.ts", "a.ts"]
  )
})

test("only a readme is a box as well", () => {
  assert.deepEqual(ids(map({ "README.md": "# Hi" })), ["README.md"])
  assert.deepEqual(partsOf(map({})), [])
})

test("folders with one folder in them are skipped", () => {
  const graph = project({
    ...many("src/main/java/com/acme/users/", 30),
    ...many("src/main/java/com/acme/orders/", 30),
  })
  assert.deepEqual(ids(graph).sort(), [
    "src/main/java/com/acme/orders/",
    "src/main/java/com/acme/users/",
  ])
})

test("a folder that holds nearly everything is opened, and there is room for it", () => {
  const files = {
    ...Object.assign(
      {},
      ...["users", "orders", "pay", "mail"].map((name) =>
        many(`features/${name}/`, 30)
      )
    ),
    ...Object.assign(
      {},
      ..."app config hooks lib public store trpc types utils worker x y"
        .split(" ")
        .map((name) => many(`${name}/`, 1))
    ),
  }
  const parts = partsOf(project(files))
  assert.ok(parts.length <= 12)
  for (const name of ["users", "orders", "pay", "mail"])
    assert.ok(
      parts.some(({ id }) => id === `features/${name}/`),
      name
    )
  assert.equal(parts.at(-1)!.name, "Everything else")
})

test("a folder with very many files shows the most important ones first", () => {
  const graph = map({
    ...Object.fromEntries(
      Array.from({ length: 60 }, (_, i) => [
        `src/f${i}.ts`,
        `import { db } from "./db"\nexport const f${i} = () => db()\n`,
      ])
    ),
    "src/db.ts": "export const db = () => 1",
  })
  const top = partsOf(graph)
  assert.equal(top.length, 12)
  assert.equal(top[0].id, "src/db.ts")
  assert.deepEqual(
    [top[11].id, top[11].name, top[11].files.length],
    ["src/*11", "Rest of src", 50]
  )
  assert.equal(partsOf(graph, "src/*11").at(-1)!.id, "src/*22")
})

test("every file is in exactly one box, at every level", () => {
  const graph = project({
    ...many("a/one/", 40),
    ...many("a/two/deep/er/", 25),
    ...many("a/", 15),
    ...many("b/", 30),
    ...many("c/x/", 4),
    ...many("c/y/", 2),
    ...many("", 5),
    ...Object.assign(
      {},
      ...Array.from({ length: 20 }, (_, index) => many(`d/part${index}/`, 3))
    ),
  })
  let looked = 0
  const check = (within: string, depth: number) => {
    const inside = filesIn(graph, within)
    const parts = partsOf(graph, within)
    assert.deepEqual(
      parts.flatMap(({ files }) => files).sort((a, b) => a - b),
      [...inside].sort((a, b) => a - b),
      within
    )
    assert.equal(new Set(parts.map(({ id }) => id)).size, parts.length, within)
    assert.equal(
      new Set(parts.map(({ name }) => name)).size,
      parts.length,
      `${within}: ${parts.map(({ name }) => name)}`
    )
    looked++
    for (const part of parts) {
      // What a box holds is what is in it when it is opened.
      assert.deepEqual(
        [...filesIn(graph, part.id)].sort((a, b) => a - b),
        [...part.files].sort((a, b) => a - b),
        part.id
      )
      if (part.files.length > 1 && depth < 6) {
        assert.ok(part.id !== within, `${within} goes in circles`)
        check(part.id, depth + 1)
      }
    }
  }
  check("", 0)
  assert.ok(looked > 5)
})

test("arrows of files add up to arrows between boxes", () => {
  const graph = map({
    ...Object.fromEntries(
      Array.from({ length: 13 }, (_, i) => [
        `ui/a${i}.ts`,
        `import { b } from "../db/b${i % 2}"\nexport const a${i} = () => b()`,
      ])
    ),
    "db/b0.ts": "export const b = () => 1",
    "db/b1.ts": "export const b = () => 1",
  })
  const parts = partsOf(graph)
  const arrows = arrowsOf(graph, [
    {
      id: "ui/",
      name: "ui",
      files: graph.files.flatMap(({ path }, i) =>
        path.startsWith("ui/") ? [i] : []
      ),
    },
    {
      id: "db/",
      name: "db",
      files: graph.files.flatMap(({ path }, i) =>
        path.startsWith("db/") ? [i] : []
      ),
    },
  ])
  assert.deepEqual(arrows, [{ from: "ui/", to: "db/", weight: 26 }])
  assert.ok(parts.length <= 12)
  assert.deepEqual(usersOf(parts, []), [])
})

test("what is inside of a file", () => {
  const { items, links } = insideOf(
    factsOf(
      "a.ts",
      `type A = 1\nconst LIMIT = 5\nexport function a() { return b(LIMIT) }\nfunction b() { return new C().go() }\nclass C {\n  go() {\n    return a()\n  }\n}`
    )
  )
  assert.deepEqual(
    items.map(({ name }) => name),
    ["a", "b", "C"]
  )
  assert.deepEqual(links, [
    [0, 1],
    [1, 2],
    [2, 0],
  ])
})

test("short words for people", () => {
  const graph = project({ "src/a.ts": 1200, "src/b.ts": 2 })
  assert.deepEqual(
    partsOf(graph).map((part) => sizeOf(graph, part)),
    ["1,201 lines · TypeScript", "3 lines · TypeScript"]
  )
  assert.equal(labelOf("app/login/page.tsx"), "login/page.tsx")
  assert.equal(labelOf("lib/db.ts"), "db.ts")
})

/* Where the boxes go */

const link = (pair: string, weight = 1): Link => {
  const [from, to] = pair.split(">")
  return { from, to, weight }
}

test("what uses others is above them, also in circles", () => {
  assert.deepEqual(
    orderOf(["db", "ui", "api"], [link("ui>api"), link("api>db")]),
    ["ui", "api", "db"]
  )
  const rows = rowsOf(
    ["a", "b", "c"],
    [link("a>b", 9), link("b>c", 9), link("c>a", 1)],
    4
  )
  assert.deepEqual(rows, [["a"], ["b"], ["c"]])
})

test("no row is wider than it should be, and everything has a place", () => {
  const names = Array.from({ length: 12 }, (_, index) => `n${index}`)
  // Everything uses everything after it.
  const links = names.flatMap((from, a) =>
    names
      .slice(a + 1)
      .map((to, b) => link(`${from}>${to}`, 1 + ((a * 7 + b * 3) % 11)))
  )
  const rows = rowsOf(names, links, 4)
  assert.ok(rows.every((row) => row.length <= 4 && row.length > 0))
  assert.ok(rows.length <= 7, `${rows.length} rows`)
  assert.deepEqual(rows.flat().sort(), [...names].sort())
  assert.deepEqual(rowsOf(names, links, 4), rows)
  assert.deepEqual(
    rowsOf(names, [], 4).map((row) => row.length),
    [4, 4, 4]
  )
  assert.deepEqual(
    rowsOf(names.slice(0, 5), [], 4).map((row) => row.length),
    [3, 2]
  )
  assert.deepEqual(rowsOf([], [], 4), [])
})

const overlaps = (
  sizes: Size[],
  places: Map<string, { x: number; y: number }>
) =>
  sizes.some((a, index) =>
    sizes.slice(index + 1).some((b) => {
      const [p, q] = [places.get(a.id)!, places.get(b.id)!]
      return (
        p.x < q.x + b.width &&
        q.x < p.x + a.width &&
        p.y < q.y + b.height &&
        q.y < p.y + a.height
      )
    })
  )

test("no box lies on another", () => {
  const sizes = Array.from(
    { length: 23 },
    (_, index): Size => ({
      id: `t${index}`,
      width: 220,
      height: 60 + ((index * 37) % 300),
    })
  )
  const links = sizes
    .slice(1)
    .map(({ id }, index) => ({ from: id, to: index % 3 ? "t0" : `t${index}` }))
  const columns = placeColumns(sizes, links, 5)
  assert.equal(columns.places.size, 23)
  assert.ok(!overlaps(sizes, columns.places))
  const rows = placeRows(
    rowsOf(
      sizes.map(({ id }) => id),
      links.map((one) => ({ ...one, weight: 1 })),
      4
    ),
    new Map(sizes.map((size) => [size.id, size]))
  )
  assert.ok(!overlaps(sizes, rows.places))
  assert.deepEqual(placeColumns([], [], 5).places.size, 0)
})

test("the strongest arrows are kept, and no box loses all of its own", () => {
  const links = [
    link("a>b", 50),
    link("a>c", 40),
    link("b>c", 30),
    link("a>d", 20),
    link("d>e", 1),
  ]
  assert.deepEqual(
    strongest(links, 4).map(({ from, to }) => `${from}>${to}`),
    ["a>b", "a>c", "a>d", "d>e"]
  )
  assert.equal(strongest(links, 9), links)
})
