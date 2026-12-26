import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { hashOf } from "./clean"
import {
  estimateFor,
  hasCode,
  isLittle,
  overviewText,
  relationsOf,
  ROOM,
  textFor,
  textsOf,
  tokensOf,
  wantedFiles,
} from "./digest"
import { graphOf } from "./graph"
import { parseDrawn, parseOverview, readOverview } from "./overview"
import { partsOf } from "./parts"
import { factsOf } from "./read"
import { keyOf, madeOf, targetOf, type Target } from "./targets"

const FILES: Record<string, string> = {
  "README.md":
    "# Shop\n\nSells shoes to people.\n\n## Orders\n\nThey are kept in Postgres.",
  "package.json":
    '{ "name": "shop", "dependencies": { "express": "4", "pg": "8", "stripe": "1" } }',
  "src/index.ts": `import express from "express"
import { orders } from "./orders/routes"
const app = express()
app.use("/orders", orders)
app.listen(3000)
`,
  "src/orders/routes.ts": `import { Router } from "express"
import { makeOrder } from "./make"
export const orders = Router()
orders.post("/", async (req, res) => {
  res.json(await makeOrder(req.body))
})
`,
  "src/orders/make.ts": `import Stripe from "stripe"
import { db } from "../db"
import { sendMail } from "./mail"
const stripe = new Stripe("")

/** Takes the money, and keeps the order. */
export async function makeOrder(order: { price: number }) {
  await stripe.charges.create({ amount: order.price })
  const saved = await db.query("insert into orders (price) values ($1)", [order.price])
  await sendMail()
  return saved
}

export function unrelated() {
  return "nothing"
}
`,
  "src/db.ts": `import { Pool } from "pg"
export const db = new Pool()
`,
  "schema.sql": `create table users (id int primary key, email text);
create table orders (id int primary key, price int, user_id int references users (id));
`,
}
const wholes = (files: Record<string, string>) =>
  Object.entries(files).map(([path, content]) => ({
    path,
    content,
    facts: factsOf(path, content),
  }))
const mapOf = (files: Record<string, string>) =>
  graphOf(
    wholes(files).map(({ path, content, facts }) => ({
      path,
      facts,
      lines: content.split("\n").length,
      size: content.length,
      hash: hashOf(content),
    }))
  )
const graph = mapOf(FILES)
const textOf = (target: Target, room = 20_000) => {
  const paths = wantedFiles(graph, target).map((file) => graph.files[file].path)
  return textFor(graph, target, {
    name: "shop",
    files: paths.map((path) => ({
      path,
      content: FILES[path],
      facts: factsOf(path, FILES[path]),
    })),
    room,
  })
}

describe("what an AI gets to read", () => {
  it("gets the whole picture as boxes, without any code", () => {
    const parts = partsOf(graph)
    const text = overviewText(graph, {
      name: "shop",
      readme: FILES["README.md"],
      room: 20_000,
      names: new Map([["src/db.ts", ["db"]]]),
    })
    for (const part of [
      'called "shop"',
      "Sells shoes to people.",
      `P${parts.length} is the box`,
      "Has: db.",
      "Stripe (payments), from P",
      "orders (id, price, user_id), linked by user_id -> users",
      "POST /orders: ",
      "<readme>\n# Shop",
    ])
      assert.ok(text.includes(part), `${part}\n\n${text}`)
    assert.match(text, /P\d -> P\d/)
    assert.ok(!text.includes("insert into"))
  })

  it("reads the code itself when there is only a little", () => {
    const files = wholes(FILES).filter(({ path }) => path.endsWith(".ts"))
    const readme = FILES["README.md"]
    assert.ok(isLittle(graph))
    const text = overviewText(graph, {
      name: "shop",
      files,
      readme,
      room: 20_000,
    })
    assert.ok(text.includes("P1 is the box"), text)
    assert.ok(text.includes("7| export async function makeOrder"), text)
    const said = estimateFor(graph, { kind: "overview" }, 20_000) - 1200
    const real = tokensOf(text.length)
    assert.ok(said > real * 0.6 && said < real * 2.2, `${said} for ${real}`)

    // What is known about the whole goes first, and the code gets what is left.
    const tight = overviewText(graph, { name: "shop", files, room: 4000 })
    assert.ok(tight.length <= 4000, String(tight.length))
    assert.ok(tight.includes("P1 is the box") && tight.includes("<code>"))
    const large = mapOf({ "src/all.ts": "export const a = 1\n".repeat(2000) })
    assert.ok(!isLittle(large))
  })

  it("keeps to the room there is", () => {
    const many = mapOf(
      Object.fromEntries(
        Array.from({ length: 900 }, (_, i) => [
          `src/part${i % 20}/file${i}.ts`,
          `/** Does the thing with the number ${i}, and then some more. */\nimport { f${i + 1} } from "../part${(i + 1) % 20}/file${i + 1}"\nexport const f${i} = () => f${i + 1}()\n`,
        ])
      )
    )
    for (const { overview } of Object.values(ROOM))
      assert.ok(
        overviewText(many, {
          name: "big",
          readme: "Text. ".repeat(5000),
          room: overview,
        }).length <=
          overview + 200
      )
    for (const room of [11_000, 60_000])
      assert.ok(
        textOf({ kind: "part", id: "src/orders/" }, room).length <= room
      )
  })

  it("explains a box with its files, its neighbours and its code", () => {
    const text = textOf({ kind: "part", id: "src/orders/" })
    for (const part of [
      'the box "src/orders/"',
      "src/orders/make.ts (",
      "Has: makeOrder, unrelated.",
      "Files that use it:\n  src/index.ts",
      "Files it uses:\n  src/db.ts",
      "Stripe (payments)",
      "./mail",
      "  orders (id, price, user_id)",
      '<file path="src/orders/make.ts">',
      "7| export async function makeOrder",
    ])
      assert.ok(text.includes(part), `${part}\n\n${text}`)
  })

  it("explains a request with only the code it goes through", () => {
    const text = textOf({ kind: "request", name: "POST /orders" })
    assert.ok(text.includes("1. "), text)
    assert.ok(text.includes("export async function makeOrder"), text)
    assert.ok(text.includes("table orders"), text)
    assert.ok(!text.includes("README"), text)
  })

  it("explains a table with its fields, and the code that uses it", () => {
    const text = textOf({ kind: "table", name: "orders" })
    for (const part of [
      "id int (key)",
      "orders.user_id -> users",
      "insert into orders",
      "create table orders",
    ])
      assert.ok(text.includes(part), `${part}\n\n${text}`)
    assert.ok(!text.includes("new Pool"), text)
  })

  it("explains one function with the code around it", () => {
    const text = textOf({
      kind: "item",
      path: "src/orders/make.ts",
      name: "makeOrder",
    })
    assert.ok(
      text.includes("It is about makeOrder in src/orders/make.ts"),
      text
    )
    assert.ok(text.includes("stripe.charges.create"), text)
  })

  it("knows about how much that takes, before it is read", () => {
    for (const target of [
      { kind: "part", id: "src/orders/" },
      { kind: "part", id: "src/orders/make.ts" },
      { kind: "request", name: "POST /orders" },
      { kind: "table", name: "orders" },
    ] satisfies Target[]) {
      const real = tokensOf(textOf(target).length)
      const said = estimateFor(graph, target, 20_000) - 1200
      assert.ok(
        said > real * 0.6 && said < real * 2,
        `${keyOf(target)}: ${said} for ${real}`
      )
    }
    assert.ok(estimateFor(graph, { kind: "overview" }, 20_000) > 1500)
  })

  it("reads a readme first, and every text there is when there is no code", () => {
    const pathsOf = (map: typeof graph) =>
      textsOf(map).map((file) => map.files[file].path)
    assert.deepEqual(pathsOf(graph), ["README.md"])
    const texts = {
      "docs/a.md": "One. ".repeat(100),
      "style.css": "a { color: red }",
      "docker-compose.yml": "services:\n  web:\n    image: web\n",
      "README.md": "# Shop\n" + "Two. ".repeat(1000),
    }
    const told = mapOf(texts)
    assert.ok(!hasCode(told))
    assert.deepEqual(pathsOf(told), [
      "README.md",
      "docker-compose.yml",
      "docs/a.md",
    ])
    const said = estimateFor(told, { kind: "overview" }, 20_000) - 1200
    assert.equal(
      said,
      tokensOf(
        texts["README.md"].length +
          texts["docs/a.md"].length +
          texts["docker-compose.yml"].length
      )
    )
  })

  it("says what belongs together", () => {
    const at = (path: string) =>
      graph.files.findIndex((file) => file.path === path)
    const { uses, usedBy, services, missing, tables, requests } = relationsOf(
      graph,
      [at("src/orders/make.ts")]
    )
    assert.deepEqual(
      uses.map(({ file }) => graph.files[file].path),
      ["src/db.ts"]
    )
    assert.deepEqual(
      usedBy.map(({ file }) => graph.files[file].path),
      ["src/orders/routes.ts"]
    )
    assert.deepEqual(
      services.map((index) => graph.services[index].name),
      ["Stripe"]
    )
    assert.equal(missing.length, 1)
    assert.deepEqual(
      tables.map((index) => graph.tables[index].name),
      ["orders"]
    )
    assert.equal(requests.length, 1)
  })
})

describe("what can be explained", () => {
  it("has a name that can be read back", () => {
    for (const target of [
      { kind: "overview" },
      { kind: "part", id: "src/*5" },
      { kind: "part", id: "src/orders/" },
      { kind: "item", path: "src/c#/a.ts", name: "Users.find" },
      { kind: "request", name: "GET /a:b/:id" },
      { kind: "table", name: "public.users" },
      { kind: "box", name: "API server" },
    ] satisfies Target[])
      assert.deepEqual(targetOf(keyOf(target)), target)
    for (const key of [
      "",
      "part:",
      "other:a",
      "item:a.ts",
      "item:#a",
      "item:a.ts#",
    ])
      assert.equal(targetOf(key), null, key)
  })

  it("notices when what it was made from has changed", () => {
    const changed = mapOf({
      ...FILES,
      "src/orders/make.ts": `${FILES["src/orders/make.ts"]}\n// more`,
    })
    const all = [
      [{ kind: "part", id: "src/orders/" }, true],
      [{ kind: "part", id: "src/db.ts" }, false],
      [{ kind: "request", name: "POST /orders" }, true],
      [{ kind: "item", path: "src/orders/make.ts", name: "makeOrder" }, true],
      [{ kind: "table", name: "orders" }, false],
      // A few more lines don't change the picture.
      [{ kind: "overview" }, false],
    ] satisfies [Target, boolean][]
    for (const [target, isChanged] of all) {
      assert.ok(madeOf(graph, target))
      assert.equal(
        madeOf(graph, target) !== madeOf(changed, target),
        isChanged,
        keyOf(target)
      )
    }
    assert.equal(madeOf(graph, { kind: "part", id: "gone/" }), null)
    assert.equal(madeOf(graph, { kind: "request", name: "GET /gone" }), null)
    const bigger = mapOf({
      ...FILES,
      "src/mail/a.ts": "export const a = 1",
      "src/mail/b.ts": "export const b = 1",
    })
    assert.notEqual(
      madeOf(graph, { kind: "overview" }),
      madeOf(bigger, { kind: "overview" })
    )
  })
})

describe("an overview from an AI", () => {
  const asked = {
    ids: ["src/orders/", "src/db.ts"],
    paths: new Set(["src/index.ts"]),
    arrows: new Set(["src/orders/ src/db.ts"]),
  }

  it("is taken apart and checked", () => {
    const answer = `<think>{"summary": "no"}</think>Here it is:
\`\`\`json
{ "summary": "A **shop** that\\nsells shoes.",
  "parts": [{ "id": "P1", "name": "Orders", "about": "Takes orders." }, { "id": "P9", "name": "Nothing" }, { "id": "P1", "name": "Again" }, { "id": "src/db.ts", "name": "Database" }],
  "arrows": [{ "from": "P1", "to": "P2", "label": "saves in" }, { "from": "P2", "to": "P1", "label": "made up" }],
  "start": [{ "path": "./src/index.ts", "why": "It starts there" }, { "path": "src/made-up.ts", "why": "No" }], }
\`\`\``
    assert.deepEqual(parseOverview(answer, asked), {
      summary: "A shop that sells shoes.",
      parts: [
        { id: "src/orders/", name: "Orders", about: "Takes orders." },
        { id: "src/db.ts", name: "Database", about: "" },
      ],
      links: [{ from: "src/orders/", to: "src/db.ts", label: "saves in" }],
      start: [{ path: "src/index.ts", why: "It starts there" }],
    })
    for (const bad of ["", "Sorry, I can't.", "[]", "{}", '{"parts": "P1"}'])
      assert.equal(parseOverview(bad, asked), null, bad)
  })

  it("can be drawn from a readme alone", () => {
    const overview = parseDrawn(`{ "summary": "A shop.",
      "boxes": [{ "id": "app", "name": "Web app", "kind": "part", "about": "Shows shoes." }, { "name": "Postgres", "kind": "store" }, { "id": "app", "name": "Twice" }, { "id": "x", "name": "Odd", "kind": "<b>" }],
      "arrows": [{ "from": "app", "to": "Postgres", "label": "reads from" }, { "from": "app", "to": "gone" }] }`)
    assert.deepEqual(overview?.drawn, {
      boxes: [
        { id: "app", name: "Web app", about: "Shows shoes.", kind: "part" },
        { id: "Postgres", name: "Postgres", about: "", kind: "store" },
        { id: "x", name: "Odd", about: "", kind: "part" },
      ],
      links: [{ from: "app", to: "Postgres", label: "reads from" }],
    })
    assert.equal(parseDrawn("no"), null)
  })

  it("is checked again when it comes out of a database", () => {
    const overview = parseOverview(
      '{"summary": "A shop.", "parts": [{"id": "P1", "name": "Orders", "about": ""}]}',
      asked
    )
    assert.deepEqual(
      readOverview(JSON.parse(JSON.stringify(overview))),
      overview
    )
    assert.deepEqual(
      readOverview({
        summary: 1,
        parts: [{ id: 1 }],
        drawn: { boxes: [{}], links: 3 },
      }),
      {
        summary: "",
        parts: [],
        links: [],
        start: [],
        drawn: { boxes: [], links: [] },
      }
    )
    assert.equal(readOverview("text"), null)
  })
})
