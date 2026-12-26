import assert from "node:assert/strict"
import { test } from "node:test"
import type { Facts } from "./facts"
import { factsOf } from "./read"

const item = ({ items }: Facts, name: string) =>
  items.find((one) => one.name === name)
const names = ({ items }: Facts) =>
  items.map(({ name, kind }) => `${kind} ${name}`)
const from = ({ imports }: Facts) => imports.map(({ from }) => from)
const routes = ({ routes }: Facts) =>
  routes.map(({ method, path, item }) => `${method} ${path} > ${item}`)

test("Go", () => {
  const facts = factsOf(
    "internal/api/users.go",
    `// Package api answers requests.
package api

import (
	"net/http"

	db "github.com/acme/shop/internal/store"
)

type Server struct {
	store *db.Store
}

// NewServer makes one.
func NewServer(s *db.Store) *Server {
	return &Server{store: s}
}

func (s *Server) handleUsers(w http.ResponseWriter, r *http.Request) {
	users, err := s.store.ListUsers(r.Context())
	if err != nil {
		return
	}
	writeJSON(w, users)
}

func (s *Server) Routes(r *gin.Engine) {
	r.GET("/users/:id", s.handleUsers)
	http.HandleFunc("POST /users", s.handleCreate)
}
`
  )
  assert.equal(facts.about, "Package api answers requests.")
  assert.deepEqual(names(facts), [
    "class Server",
    "function NewServer",
    "function handleUsers",
    "function Routes",
  ])
  assert.deepEqual(from(facts), [
    "net/http",
    "github.com/acme/shop/internal/store",
  ])
  assert.ok(item(facts, "handleUsers")!.uses.includes("ListUsers"))
  assert.ok(item(facts, "handleUsers")!.uses.includes("writeJSON"))
  assert.equal(item(facts, "NewServer")!.about, "NewServer makes one.")
  assert.deepEqual(routes(facts), [
    "GET /users/:id > handleUsers",
    "POST /users > handleCreate",
  ])
})

test("Java with Spring", () => {
  const facts = factsOf(
    "src/main/java/com/acme/UserController.java",
    `package com.acme;

import com.acme.users.UserService;
import java.util.List;

/** Answers what is asked about users. */
@RestController
@RequestMapping("/api/users")
public class UserController {
    private final UserService users;

    public UserController(UserService users) {
        this.users = users;
    }

    @GetMapping("/{id}")
    public ResponseEntity<User> getUser(@PathVariable Long id) {
        if (id == null) {
            return null;
        }
        return ResponseEntity.ok(users.findById(id));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public User create(@RequestBody NewUser body) {
        return users.create(body);
    }
}
`
  )
  assert.deepEqual(names(facts), [
    "class UserController",
    "function getUser",
    "function create",
  ])
  assert.deepEqual(from(facts), [
    "com.acme.users.UserService",
    "java.util.List",
  ])
  assert.deepEqual(routes(facts), [
    "GET /api/users/{id} > getUser",
    "POST /api/users > create",
  ])
  assert.ok(item(facts, "UserController")!.uses.includes("UserService"))
})

test("C#, PHP, Ruby, Rust, Kotlin, Swift, C and shell", () => {
  const cases: [
    path: string,
    source: string,
    names: string[],
    from: string[],
  ][] = [
    [
      "Users.cs",
      `using Acme.Data;\nnamespace Acme\n{\n    public class UsersController : ControllerBase\n    {\n        [HttpGet("{id}")]\n        public async Task<IActionResult> Get(int id)\n        {\n            return Ok(await _repo.Find(id));\n        }\n    }\n}\n`,
      ["class UsersController", "function Get"],
      ["Acme.Data"],
    ],
    [
      "app/Models/User.php",
      `<?php\nuse App\\Support\\Mail;\nrequire_once __DIR__ . '/helpers.php';\nclass User extends Model\n{\n    public function posts()\n    {\n        return $this->hasMany(Post::class);\n    }\n}\n`,
      ["class User", "function posts"],
      ["App\\Support\\Mail", "/helpers.php"],
    ],
    [
      "app/models/user.rb",
      `require_relative "concerns/named"\n# Someone who signed up.\nclass User < ApplicationRecord\n  has_many :posts\n\n  def full_name\n    "#{first} #{last}"\n  end\n\n  def self.find_by_mail(mail)\n    Mailer.check(mail)\n  end\nend\n`,
      ["class User", "function full_name", "function find_by_mail"],
      ["concerns/named"],
    ],
    [
      "src/main.rs",
      `mod store;\nuse crate::store::Store;\nuse serde::Serialize;\n\npub struct App<'a> { store: &'a Store }\n\npub async fn run(app: App<'_>) -> Result<(), Error> {\n    app.store.load().await\n}\n\nfn main() {\n    run(App { store: &Store::new() });\n}\n`,
      ["class App", "function run", "function main"],
      ["store", "crate::store::Store", "serde::Serialize"],
    ],
    [
      "Main.kt",
      `import com.acme.Repo\n\ndata class User(val id: Int)\n\nclass Service(private val repo: Repo) {\n    suspend fun load(id: Int): User = repo.find(id)\n}\n\nfun main() {\n    Service(Repo()).load(1)\n}\n`,
      ["class User", "class Service", "function load", "function main"],
      ["com.acme.Repo"],
    ],
    [
      "App.swift",
      `import SwiftUI\n\nstruct HomeView: View {\n    func load() async {\n        await Api.shared.fetch()\n    }\n}\n`,
      ["class HomeView", "function load"],
      [],
    ],
    [
      "src/db.c",
      `#include <stdio.h>\n#include "db.h"\n\nstatic int open_file(const char *path) {\n    if (path == NULL) {\n        return -1;\n    }\n    return 0;\n}\n\nstruct row *db_find(struct db *db, int id)\n{\n    open_file("a");\n    return NULL;\n}\n`,
      ["function open_file", "function db_find"],
      ["stdio.h", "db.h"],
    ],
    [
      "run.sh",
      `#!/bin/bash\nsource ./lib.sh\nbuild() {\n  npm run build\n}\nfunction ship {\n  build\n}\nship\n`,
      ["function build", "function ship"],
      ["./lib.sh"],
    ],
  ]
  for (const [path, source, expected, needs] of cases) {
    const facts = factsOf(path, source)
    assert.deepEqual(names(facts), expected, path)
    assert.deepEqual(from(facts), needs, path)
  }
})

test("Laravel and Rails say where their addresses go", () => {
  assert.deepEqual(
    routes(
      factsOf(
        "routes/web.php",
        `<?php\nRoute::get('/users/{id}', [UserController::class, 'show']);\nRoute::post('/login', 'AuthController@login');\nRoute::get('/', function () { return view('home'); });\n`
      )
    ),
    ["GET /users/{id} > show", "POST /login > login", "GET / > "]
  )
  assert.deepEqual(
    routes(
      factsOf(
        "config/routes.rb",
        `Rails.application.routes.draw do\n  root "home#index"\n  get "/about", to: "pages#about"\n  resources :posts\nend\n`
      )
    ),
    ["GET /about > about", "ANY /posts > "]
  )
})

test("only outside services that are known are taken from texts", () => {
  const facts = factsOf(
    "pay.go",
    `package pay\n\n// See https://docs.example.org\nfunc Charge() {\n\thttp.Post("https://api.stripe.com/v1/charges", "x", nil)\n\tlog("https://some.example.org/page")\n}\n`
  )
  assert.deepEqual(item(facts, "Charge")!.calls, ["ANY https://api.stripe.com"])
})

test("half-written and strange code never fails, in any language", () => {
  for (const ending of "go java cs php rb rs kt swift c cpp sh lua ps1 ex scala dart sql prisma html css graphql".split(
    " "
  ))
    for (const source of [
      "",
      "class",
      "func (",
      "((((",
      "}}}}",
      "/* ",
      "'",
      "def\n\tdef",
      "é😀",
    ])
      assert.ok(factsOf(`a.${ending}`, source), ending)
})

test("long files don't take long", () => {
  const start = performance.now()
  for (const ending of ["java", "cs", "c", "go", "php"]) {
    factsOf(
      `a.${ending}`,
      "public static final int a b c d e f g h ".repeat(10_000)
    )
    factsOf(`a.${ending}`, "foo(bar, baz) ".repeat(20_000))
    factsOf(`a.${ending}`, "    return a.b.c.d;\n".repeat(20_000))
  }
  assert.ok(performance.now() - start < 8000, String(performance.now() - start))
})
