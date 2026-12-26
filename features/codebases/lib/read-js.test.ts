import assert from "node:assert/strict"
import { test } from "node:test"
import { START, type Facts } from "./facts"
import { factsOf } from "./read"

const read = (source: string, path = "src/a.ts") => factsOf(path, source)
const item = ({ items }: Facts, name: string) =>
  items.find((one) => one.name === name)
const routes = ({ routes }: Facts) =>
  routes.map(({ method, path, item }) => `${method} ${path} > ${item}`)

test("every way to take something from another file", () => {
  const { imports } = read(`
import a, { b as c, type D } from "./one"
import * as e from './two'
import type { F } from "./three"
import { type G } from "./four"
import "./five.css"
export { h as i } from "./six"
export * from "./seven"
const { j, k: l } = require("./eight")
const m = await import("./nine")
const lazy = dynamic(() => import("./ten"))
import {
  n,
  o,
} from "./eleven"
const no = "import x from './none'"
`)
  assert.deepEqual(
    imports.map(({ from, names, types, again }) => [
      from,
      names.map((pair) => pair.join("<")).join(),
      ...(types ? ["types"] : []),
      ...(again ? ["again"] : []),
    ]),
    [
      ["./one", "a<default,c<b"],
      ["./two", "e<*"],
      ["./three", "F<F", "types"],
      ["./four", "", "types"],
      ["./five.css", ""],
      ["./six", "i<h", "again"],
      ["./seven", "*<*", "again"],
      ["./eight", "j<j,l<k"],
      ["./nine", "m<*"],
      ["./ten", ""],
      ["./eleven", "n<n,o<o"],
    ]
  )
  assert.equal(imports[0].line, 2)
})

test("what a file is made of, with what each thing uses", () => {
  const facts = read(
    `"use client"
// Signing in, and staying signed in.

import { db } from "@/lib/db"
import { hash } from "./hash"

const LIMIT = 5

/** Looks someone up by their email. */
export async function findUser(email: string) {
  return db.user.findUnique({ where: { email } })
}

export const signIn = async (email: string, password: string) => {
  const user = await findUser(email)
  if (!user || tries > LIMIT) return null
  return hash(password) === user.hash ? user : null
}

export default function LoginPage() {
  const send = () => fetch("/api/login", { method: "POST" })
  return <Form onSubmit={send} />
}

type User = { id: string }
export { LIMIT as MOST }
`,
    "app/login.tsx"
  )
  assert.equal(facts.about, "Signing in, and staying signed in.")
  assert.deepEqual(
    facts.items.map(({ name, kind, line, end }) => [name, kind, line, end]),
    [
      ["LIMIT", "value", 7, 7],
      ["findUser", "function", 10, 12],
      ["signIn", "function", 14, 18],
      ["LoginPage", "component", 20, 23],
      ["User", "type", 25, 25],
    ]
  )
  const find = item(facts, "findUser")!
  assert.equal(find.about, "Looks someone up by their email.")
  assert.deepEqual(find.uses, ["db.user"])
  assert.deepEqual(find.tables, ["user"])
  assert.equal(find.shared, true)
  assert.deepEqual(item(facts, "signIn")!.uses, ["findUser", "LIMIT", "hash"])
  assert.deepEqual(item(facts, "LoginPage")!.calls, ["POST /api/login"])
  assert.equal(item(facts, "User")!.shared, undefined)
  assert.deepEqual(facts.exports, { default: "LoginPage", MOST: "LIMIT" })
})

test("the methods of a class, with the classes it is given", () => {
  const facts = read(`
@Injectable()
export class OrdersService {
  private readonly logger = new Logger("orders")

  constructor(
    private readonly users: UsersService,
    private readonly mail: MailService,
  ) {}

  /** Places an order. */
  async create(userId: string) {
    const user = await this.users.findOne(userId)
    if (!user) throw new Error("no")
    return this.save(user)
  }

  private save = async (user: User) => {
    await this.mail.send(user)
  }
}
`)
  assert.deepEqual(
    facts.items.map(({ name, kind }) => [name, kind]),
    [
      ["OrdersService", "class"],
      ["OrdersService.create", "method"],
      ["OrdersService.save", "method"],
    ]
  )
  const create = item(facts, "OrdersService.create")!
  assert.deepEqual(create.uses, ["UsersService.findOne", "OrdersService.save"])
  assert.equal(create.about, "Places an order.")
  assert.deepEqual(item(facts, "OrdersService.save")!.uses, [
    "MailService.send",
  ])
})

test("the addresses an Express app answers to", () => {
  const facts = read(`
const express = require("express")
const users = require("./users")
const { list, create } = require("./posts")
const app = express()
app.use(express.json())
app.use("/users", users)
app.get("/", (req, res) => res.send("hi"))
app.post("/posts", requireLogin, create)
router.route("/posts/:id").get(list).delete(async (req, res) => { await list() })
api.get("/not-a-route", { headers })
const data = await client.get("/neither", x => x)
app.listen(3000)
module.exports = app
`)
  assert.deepEqual(routes(facts), [
    "GET / > GET /",
    "POST /posts > POST /posts",
    "GET /posts/:id > GET /posts/:id",
    "DELETE /posts/:id > DELETE /posts/:id",
  ])
  assert.deepEqual(facts.mounts, [["/users", "users"]])
  assert.deepEqual(item(facts, "POST /posts")!.uses, ["create"])
  assert.deepEqual(item(facts, "DELETE /posts/:id")!.uses, ["list"])
  assert.deepEqual(facts.exports, { default: "app" })
})

test("a NestJS controller", () => {
  const facts = read(`
@Controller("cats")
export class CatsController {
  constructor(private cats: CatsService) {}

  @Get()
  findAll() {
    return this.cats.findAll()
  }

  @UseGuards(AuthGuard)
  @Post(":id/toys")
  addToy(@Param("id") id: string) {
    return this.cats.addToy(id)
  }
}
`)
  assert.deepEqual(routes(facts), [
    "GET /cats > CatsController.findAll",
    "POST /cats/:id/toys > CatsController.addToy",
  ])
  assert.deepEqual(item(facts, "CatsController.addToy")!.uses, [
    "CatsService.addToy",
  ])
})

test("the procedures of a tRPC router, and what a router is called in another", () => {
  const facts = read(`
import { db } from "../db"
export const postsRouter = createTRPCRouter({
  list: publicProcedure.query(() => db.post.findMany()),
  /** Writes one. */
  create: protectedProcedure
    .input(z.object({ title: z.string() }))
    .mutation(async ({ input }) => {
      return db.post.create({ data: input })
    }),
})
export const appRouter = createTRPCRouter({ posts: postsRouter, users: usersRouter })
`)
  assert.deepEqual(routes(facts), [
    "TRPC posts.list > posts.list",
    "TRPC posts.create > posts.create",
  ])
  assert.deepEqual(item(facts, "posts.create")!.tables, ["post"])
  assert.deepEqual(facts.mounts, [
    ["posts", "postsRouter"],
    ["users", "usersRouter"],
  ])
})

test("pages and routes that are told by where their file is", () => {
  const at = (path: string, source = "export default function Page() {}") =>
    routes(read(source, path))
  assert.deepEqual(at("app/(shop)/items/[id]/page.tsx"), [
    "PAGE /items/:id > Page",
  ])
  assert.deepEqual(at("src/app/page.tsx"), ["PAGE / > Page"])
  assert.deepEqual(
    at(
      "app/api/users/[...rest]/route.ts",
      "export async function GET() {}\nexport const POST = handler(async () => {})\nfunction help() {}"
    ),
    ["GET /api/users/:rest* > GET", "POST /api/users/:rest* > POST"]
  )
  assert.deepEqual(at("pages/api/login.ts"), ["ANY /api/login > Page"])
  assert.deepEqual(at("pages/blog/index.tsx"), ["PAGE /blog > Page"])
  assert.deepEqual(at("pages/_app.tsx"), [])
  assert.deepEqual(
    at("src/routes/a/[id]/+page.svelte", "<script>let a</script>"),
    [`PAGE /a/:id > ${START}`]
  )
  assert.deepEqual(
    at("server/api/users/[id].get.ts", "export default (e) => 1"),
    ["GET /api/users/:id > default"]
  )
  assert.deepEqual(at("features/pages/list.ts"), [])
})

test("the scripts of a Vue file are read, and keep their lines", () => {
  const facts = read(
    `<template>\n  <p>{{ import }}</p>\n</template>\n<script setup lang="ts">\nimport { load } from "./load"\nconst rows = load()\n</script>\n<style>a { b: c }</style>`,
    "src/Rows.vue"
  )
  assert.deepEqual(
    facts.imports.map(({ from, line }) => [from, line]),
    [["./load", 5]]
  )
  assert.deepEqual(item(facts, "rows")!.uses, ["load"])
})

test("the addresses it calls, also with a start that is kept elsewhere", () => {
  const { items } = read(`
const API = "https://api.telegram.org"
export const send = (id: string) => fetch(\`\${API}/bot/send\`, {
  method: "POST",
})
export const one = () => axios.get(\`/api/users/\${id}?full=1\`)
export const two = () => axios.delete("/api/users")
export const three = () => trpc.users.list.useQuery()
export const four = () => fetch(url)
export const five = () => ky.post(\`\${BASE}/api/login\`)
`)
  assert.deepEqual(
    items.flatMap(({ calls }) => calls ?? []),
    [
      "POST https://api.telegram.org/bot/send",
      "GET /api/users/*",
      "DELETE /api/users",
      "TRPC users.list",
      "POST /api/login",
    ]
  )
})

test("code without functions still says what happens when it runs", () => {
  const facts = read(`
import { connect } from "./db"
import { start } from "./server"
connect().then(() => start(3000))
`)
  assert.deepEqual(facts.items, [
    { name: START, kind: "start", line: 4, end: 4, uses: ["connect", "start"] },
  ])
})

test("code that isn't indented is read too", () => {
  const facts = read(
    `function a() {\nconst b = 1\nreturn c()\n}\nfunction c() {\nreturn 2\n}`
  )
  assert.deepEqual(
    facts.items.map(({ name, line, end }) => [name, line, end]),
    [
      ["a", 1, 4],
      ["c", 5, 7],
    ]
  )
  assert.deepEqual(item(facts, "a")!.uses, ["c"])
})

test("half-written and strange code never fails", () => {
  for (const source of [
    "",
    "export default",
    "import {",
    "function (",
    "class {",
    "@A(@B(",
    "const a = `${`${",
    "}}}}))))",
    "app.get('/a',",
    "export const x = router({ a: procedure",
    "é😀 const ü = () => 1",
  ])
    for (const path of ["a.ts", "a.tsx", "a.vue", "app/api/a/route.ts"])
      assert.ok(factsOf(path, source), source)
})

test("a very long line doesn't take long", () => {
  const start = performance.now()
  read(`const a = [${"{ b: 'c', d: [1, 2] }, ".repeat(20_000)}]`)
  read(`const a = "${"x ".repeat(200_000)}"`)
  read("@A ".repeat(20_000))
  read("a.".repeat(50_000))
  assert.ok(performance.now() - start < 4000)
})

test("a router is known by how it is made, whatever it is called", () => {
  const facts = read(`
import { create, show } from "./answers"
export const orders: Router = Router()
const users$ = new Hono<{ Bindings: Env }>()
const cache = new Map()
orders.post("/", create)
users$.get("/:id", show)
orders.use("/items", items)
cache.get("/not-a-route", 1)
`)
  assert.deepEqual(routes(facts), ["POST / > POST /", "GET /:id > GET /:id"])
  assert.deepEqual(item(facts, "POST /")?.uses, ["create"])
  assert.deepEqual(facts.mounts, [["/items", "items"]])
})
