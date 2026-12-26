import assert from "node:assert/strict"
import { test } from "node:test"
import { graphOf, type Graph } from "./graph"
import { factsOf } from "./read"

/** A project, given as its files. */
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
const links = ({ files, links }: Graph) =>
  links.map(([from, to]) => `${files[from].path} > ${files[to].path}`).sort()
const missing = ({ missing }: Graph) => missing.map(({ name }) => name).sort()
const services = ({ services }: Graph) =>
  services.map(({ name }) => name).sort()
/** A request with its steps, as "GET /a: one > two > [table] users". */
const request = ({ requests }: Graph, name: string) => {
  const found = requests.find(
    ({ method, path }) => `${method} ${path}` === name
  )
  assert.ok(
    found,
    `${name} is one of ${requests.map(({ method, path }) => `${method} ${path}`)}`
  )
  const say = (index: number) => {
    const { kind, name } = found.steps[index]
    return kind === "item" ? name : `[${kind}] ${name}`
  }
  return found.links.map(([from, to]) => `${say(from)} > ${say(to)}`)
}

test("imports are followed to their files, however they are written", () => {
  const graph = map({
    "tsconfig.json": `{ "compilerOptions": { "baseUrl": ".", "paths": { "@/*": ["./src/*"], /* ours */ "~ui": ["./src/ui/index.ts"], } } }`,
    "src/a.ts": `import { b } from "./b.js"
import c from "@/lib/c"
import { button } from "~ui"
import { d } from "src/d"
import { gone } from "@/lib/gone"
import { away } from "../away"
import "./a.css"
import data from "./data.json"
import type { Shape } from "./shapes"
import express from "express"
import fs from "node:fs"
import path from "path"
b(c, button, d)`,
    "src/b.ts": "export const b = () => 1",
    "src/lib/c/index.tsx": "export default function C() {}",
    "src/ui/index.ts": `export { button } from "./button"`,
    "src/ui/button.ts": "export const button = () => 1",
    "src/d.js": "exports.d = () => 1",
    "src/shapes.ts": "export type Shape = { a: 1 }",
  })
  assert.deepEqual(links(graph), [
    "src/a.ts > src/b.ts",
    "src/a.ts > src/d.js",
    "src/a.ts > src/lib/c/index.tsx",
    // Only a description, but without the arrow nothing would lead there.
    "src/a.ts > src/shapes.ts",
    "src/a.ts > src/ui/button.ts",
    "src/a.ts > src/ui/index.ts",
    "src/ui/index.ts > src/ui/button.ts",
  ])
  assert.deepEqual(missing(graph), ["away", "src/lib/gone"])
  assert.deepEqual(graph.packages, ["express"])
})

test("the packages of one codebase know each other", () => {
  const graph = map({
    "package.json": `{ "name": "all", "description": "A shop." }`,
    "apps/web/package.json": `{ "name": "web" }`,
    "apps/web/tsconfig.json": `{ "compilerOptions": { "paths": { "@/*": ["./*"] } } }`,
    "apps/web/page.ts": `import { db } from "@acme/db"\nimport { log } from "@acme/db/log"\nimport { x } from "@/x"\nx(db, log)`,
    "apps/web/x.ts": "export const x = () => 1",
    "packages/db/package.json": `{ "name": "@acme/db" }`,
    "packages/db/src/index.ts": "export const db = () => 1",
    "packages/db/src/log.ts": "export const log = () => 1",
  })
  assert.deepEqual(links(graph), [
    "apps/web/page.ts > apps/web/x.ts",
    "apps/web/page.ts > packages/db/src/index.ts",
    "apps/web/page.ts > packages/db/src/log.ts",
  ])
  assert.equal(graph.about, "A shop.")
})

test("without settings, the usual ways to write an import still work", () => {
  const graph = map({
    "src/lib/db.ts": "export const db = 1",
    "src/app.ts": `import { db } from "@/lib/db"\nimport { gone } from "@/lib/gone"\ndb()`,
  })
  assert.deepEqual(links(graph), ["src/app.ts > src/lib/db.ts"])
  assert.deepEqual(missing(graph), ["lib/gone"])
})

test("a Node server, from the address to the database", () => {
  const graph = map({
    "server.js": `const express = require("express")
const users = require("./routes/users")
const app = express()
app.use("/api/users", users)
app.listen(3000)`,
    "routes/users.js": `const { Router } = require("express")
const service = require("../services/users")
const router = Router()
router.get("/:id", service.find)
router.post("/", async (req, res) => {
  const user = await service.create(req.body)
  res.json(user)
})
module.exports = router`,
    "services/users.js": `const { pool } = require("../db")
const { welcome } = require("./mail")
async function find(req, res) {
  const { rows } = await pool.query("select * from users where id = $1", [req.params.id])
  res.json(rows[0])
}
async function create(body) {
  await pool.query("INSERT INTO users (email) VALUES ($1)", [body.email])
  await welcome(body.email)
}
module.exports = { find, create }`,
    "services/mail.js": `const { Resend } = require("resend")
const resend = new Resend(process.env.KEY)
exports.welcome = (to) => resend.emails.send({ to })`,
    "db.js": `const { Pool } = require("pg")
exports.pool = new Pool()`,
    "schema.sql": "create table users (id serial primary key, email text);",
  })
  assert.deepEqual(services(graph), ["PostgreSQL", "Resend"])
  assert.deepEqual(request(graph, "GET /api/users/:id"), [
    "GET /:id > find",
    "find > [table] users",
  ])
  assert.deepEqual(request(graph, "POST /api/users"), [
    "POST / > create",
    "create > welcome",
    "create > [table] users",
    "welcome > [service] Resend",
  ])
  assert.deepEqual(
    graph.tableUses.map(([file, table]) => [
      graph.files[file].path,
      graph.tables[table].name,
    ]),
    [["services/users.js", "users"]]
  )
})

test("a page, through the request it makes, to the table", () => {
  const graph = map({
    "app/login/page.tsx": `import { LoginForm } from "@/components/login-form"
export default function LoginPage() { return <LoginForm /> }`,
    "components/login-form.tsx": `export function LoginForm() {
  const send = () => fetch("/api/login", { method: "POST" })
  return <form onSubmit={send} />
}`,
    "app/api/login/route.ts": `import { prisma } from "@/lib/db"
export async function POST() {
  return prisma.user.findFirst()
}`,
    "lib/db.ts": `import { PrismaClient } from "@prisma/client"
export const prisma = new PrismaClient()`,
    "prisma/schema.prisma": "model User {\n  id Int @id\n}",
  })
  assert.deepEqual(request(graph, "PAGE /login"), [
    "LoginPage > LoginForm",
    "LoginForm > [request] POST /api/login",
    "[request] POST /api/login > POST",
    "POST > [table] User",
  ])
  assert.deepEqual(services(graph), ["Database"])
})

test("a tRPC call goes to its procedure, whatever its router is called", () => {
  const graph = map({
    "server/index.ts": `import { postRouter } from "./post"
export const appRouter = createTRPCRouter({ posts: postRouter })`,
    "server/post.ts": `import { db } from "./db"
import { posts } from "./schema"
export const postRouter = createTRPCRouter({
  list: publicProcedure.query(() => db.select().from(posts)),
})`,
    "server/db.ts": `import { drizzle } from "drizzle-orm/node-postgres"
export const db = drizzle(process.env.URL)`,
    "server/schema.ts": `export const posts = pgTable("posts", { id: serial("id") })`,
    "app/page.tsx": `import { trpc } from "./trpc"
export default function Home() {
  const { data } = trpc.posts.list.useQuery()
  return <p>{data}</p>
}`,
  })
  assert.deepEqual(request(graph, "PAGE /"), [
    "Home > [missing] app/trpc",
    "Home > [request] TRPC posts.list",
    "[request] TRPC posts.list > post.list",
    "post.list > [table] posts",
  ])
  assert.deepEqual(missing(graph), ["app/trpc"])
})

test("a Python API", () => {
  const graph = map({
    "backend/app/main.py": `from fastapi import FastAPI
from app.routers import users
from app import settings

app = FastAPI()
app.include_router(users.router, prefix="/api")`,
    "backend/app/routers/__init__.py": "# none\n",
    "backend/app/routers/users.py": `from fastapi import APIRouter
from .. import crud
from ..mail import send_welcome
import stripe

router = APIRouter(prefix="/users")

@router.post("/")
def create_user(body):
    user = crud.create(body)
    send_welcome(user)
    stripe.Customer.create(email=user.email)
    return user`,
    "backend/app/crud.py": `from .models import User
def create(body):
    return User.create(body)`,
    "backend/app/models.py": `from sqlalchemy import Column
class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True)`,
  })
  assert.deepEqual(links(graph), [
    "backend/app/crud.py > backend/app/models.py",
    "backend/app/main.py > backend/app/routers/users.py",
    "backend/app/routers/users.py > backend/app/crud.py",
  ])
  assert.deepEqual(missing(graph), ["app/settings", "mail"])
  assert.deepEqual(services(graph), ["Database", "Stripe"])
  assert.deepEqual(request(graph, "POST /api/users"), [
    "create_user > create",
    "create_user > [missing] mail",
    "create_user > [service] Stripe",
    "create > [table] User",
  ])
})

test("Django's addresses go through the files that include each other", () => {
  const graph = map({
    "site/urls.py": `from django.urls import include, path
urlpatterns = [path("blog/", include("blog.urls"))]`,
    "blog/__init__.py": "x = 1",
    "blog/urls.py": `from django.urls import path
from . import views
urlpatterns = [path("<int:pk>/", views.detail)]`,
    "blog/views.py": `from .models import Post
def detail(request, pk):
    return Post.objects.get(pk=pk)`,
    "blog/models.py": `from django.db import models
class Post(models.Model):
    title = models.TextField()`,
  })
  assert.deepEqual(request(graph, "ANY /blog/<int:pk>"), [
    "detail > [table] Post",
  ])
})

test("Go, through its packages", () => {
  const graph = map({
    "go.mod": "module github.com/acme/shop\n\ngo 1.24",
    "main.go": `package main
import "github.com/acme/shop/internal/api"
func main() {
	api.Serve()
}`,
    "internal/api/api.go": `package api
import (
	"github.com/acme/shop/internal/store"
	"github.com/acme/shop/internal/gone"
)
func Serve() {
	r.GET("/users", listUsers)
}
func listUsers(c *gin.Context) {
	store.List()
	write(c)
}`,
    "internal/api/write.go": "package api\nfunc write(c *gin.Context) {\n}",
    "internal/store/store.go": `package store
import _ "github.com/lib/pq"
func List() {
	db.Query("SELECT * FROM users")
}`,
    "other/list.go": "package other\nfunc List() {\n}",
  })
  assert.deepEqual(links(graph), [
    "internal/api/api.go > internal/api/write.go",
    "internal/api/api.go > internal/store/store.go",
    "main.go > internal/api/api.go",
  ])
  assert.deepEqual(missing(graph), ["internal/gone"])
  assert.deepEqual(services(graph), ["PostgreSQL"])
})

test("Java, by the names of its classes", () => {
  const graph = map({
    "src/main/java/a/UserController.java": `package a;
import a.data.UserService;
@RestController
public class UserController {
    private final UserService users;
    @GetMapping("/users")
    public List<User> all() { return UserService.all(); }
}`,
    "src/main/java/a/data/UserService.java": `package a.data;
public class UserService {
    public static List<User> all() { return null; }
    public void save() {}
}`,
    "src/main/java/a/Other.java":
      "package a;\npublic class Other {\n    void x() { repo.save(); }\n}",
  })
  assert.deepEqual(links(graph), [
    "src/main/java/a/UserController.java > src/main/java/a/data/UserService.java",
  ])
  const shop = map({
    "src/main/java/com/acme/App.java": `package com.acme;
import com.acme.users.UserService;
import org.springframework.boot.SpringApplication;
import java.util.List;
import com.acme.mail.*;
public class App { }`,
  })
  assert.deepEqual(missing(shop), ["com/acme/users/UserService"])
  assert.deepEqual(shop.packages, ["org.springframework"])
})

test("a script on its own says what happens when it is started", () => {
  const graph = map({
    "clean.py": `import csv
def read(path):
    """Reads the rows."""
    return list(csv.reader(open(path)))
def main():
    rows = read("a.csv")
    print(rows)
if __name__ == "__main__":
    main()`,
  })
  assert.deepEqual(request(graph, "RUN clean.py"), [
    "clean.py > main",
    "main > read",
  ])
})

test("migrations are followed one after the other, and only without a schema", () => {
  const migrations = {
    "migrations/001.sql":
      "create table users (id int primary key); create table old (id int);",
    "migrations/002.sql":
      "alter table users add column team_id int references teams(id); drop table old;",
    "migrations/003.sql": "create table teams (id int primary key);",
  }
  const graph = map(migrations)
  assert.deepEqual(
    graph.tables.map(
      ({ name, fields }) => `${name}: ${fields.map(({ name }) => name)}`
    ),
    ["users: id,team_id", "teams: id"]
  )
  assert.deepEqual(graph.tableLinks, [{ from: 0, to: 1, field: "team_id" }])
  const both = map({
    ...migrations,
    "prisma/schema.prisma": "model User {\n  id Int @id\n}",
  })
  assert.deepEqual(
    both.tables.map(({ name }) => name),
    ["User"]
  )
})

test("a relation that both sides name is one arrow", () => {
  const { tableLinks, tables } = map({
    "schema.prisma": `model User {
  id Int @id
  posts Post[]
  tags Tag[]
}
model Post {
  id Int @id
  userId Int
  user User @relation(fields: [userId], references: [id])
}
model Tag {
  id Int @id
  users User[]
}`,
  })
  assert.deepEqual(
    tableLinks.map(
      ({ from, to, field, many }) =>
        `${tables[from].name}.${field} >${many ? ">" : ""} ${tables[to].name}`
    ),
    ["Post.userId > User", "User.tags >> Tag"]
  )
})

test("tests, settings and styles are listed, but don't add anything of their own", () => {
  const graph = map({
    "a.ts": "export const a = () => 1",
    "a.test.ts": `import { a } from "./a"\nimport Stripe from "stripe"\nimport { x } from "./x"\na()`,
    "a.css": "p { color: red }",
    "readme.md":
      "# Shop\n\n[![x](y)](z)\n\nSells **shoes** to people.\n\n## Install",
  })
  assert.deepEqual(services(graph), [])
  assert.deepEqual(missing(graph), [])
  assert.equal(graph.about, "Sells shoes to people.")
  assert.deepEqual(
    graph.files.map(({ path, kind }) => `${path} ${kind}`),
    ["a.css style", "a.test.ts test", "a.ts code", "readme.md docs"]
  )
})

test("code that goes in circles ends", () => {
  const graph = map({
    "a.ts": `import { b } from "./b"\nexport * from "./b"\nexport const a = () => b()\nexport function GET() { return a() }`,
    "b.ts": `import { a } from "./a"\nexport * from "./a"\nexport const b = () => a()`,
    "app/api/x/route.ts": `import { a, nothing } from "../../../a"\nexport const GET = () => a(nothing)`,
  })
  assert.ok(request(graph, "GET /api/x").length > 0)
  assert.deepEqual(map({}).files, [])
})

test("a project with thousands of files doesn't take long", () => {
  const files: Record<string, string> = {}
  for (let index = 0; index < 4000; index++)
    files[`src/part${index % 40}/file${index}.ts`] =
      `import { f${(index * 7) % 4000} } from "../part${((index * 7) % 4000) % 40}/file${(index * 7) % 4000}"\n` +
      `export const f${index} = () => f${(index * 7) % 4000}()\n`
  const start = performance.now()
  const graph = map(files)
  const took = performance.now() - start
  assert.ok(graph.links.length > 3900)
  assert.ok(took < 6000, `${took}`)
})
