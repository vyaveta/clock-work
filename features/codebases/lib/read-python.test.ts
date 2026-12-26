import assert from "node:assert/strict"
import { test } from "node:test"
import { START, type Facts } from "./facts"
import { factsOf } from "./read"

const read = (source: string, path = "app/main.py") => factsOf(path, source)
const item = ({ items }: Facts, name: string) =>
  items.find((one) => one.name === name)
const routes = ({ routes }: Facts) =>
  routes.map(({ method, path, item }) => `${method} ${path} > ${item}`)

test("every way to take something from another file", () => {
  const { imports } = read(`import os, stripe as pay
from .models import User, Post as Article
from ..core.db import (
    session,  # the connection
    engine,
)
from app import crud
import app.services.mail
from typing import TYPE_CHECKING
if TYPE_CHECKING:
    from .types import Shape

def later():
    from .slow import run
    return run()
`)
  assert.deepEqual(
    imports.map(({ from, names, types }) => [
      from,
      names.map((pair) => pair.join("<")).join(),
      ...(types ? ["types"] : []),
    ]),
    [
      ["os", "os<*"],
      ["stripe", "pay<*"],
      [".models", "User<User,Article<Post"],
      ["..core.db", "session<session,engine<engine"],
      ["app", "crud<crud"],
      ["app.services.mail", "app<*"],
      ["typing", "TYPE_CHECKING<TYPE_CHECKING"],
      [".types", "Shape<Shape", "types"],
      [".slow", "run<run"],
    ]
  )
})

test("a FastAPI app", () => {
  const facts = read(`"""The users of the shop."""
from fastapi import APIRouter, Depends
from . import crud
from .db import get_db

router = APIRouter(prefix="/users", tags=["users"])

@router.get("/{user_id}")
async def read_user(user_id: int, db=Depends(get_db)):
    """Gives back one user.

    Raises when there is none.
    """
    return crud.get_user(db, user_id)


@router.post(
    "/",
    status_code=201,
)
def create_user(body: UserIn):
    requests.post(f"{HOOKS}/new-user", json=body)
    return crud.create_user(body)

app.include_router(router, prefix="/api")
`)
  assert.equal(facts.about, "The users of the shop.")
  assert.deepEqual(routes(facts), [
    "GET /users/{user_id} > read_user",
    "POST /users/ > create_user",
  ])
  assert.deepEqual(facts.mounts, [["/api", "router"]])
  const one = item(facts, "read_user")!
  assert.deepEqual([one.line, one.end], [8, 14])
  assert.equal(one.about, "Gives back one user.")
  assert.deepEqual(one.uses, ["router.get", "get_db", "crud.get_user"])
  assert.deepEqual(item(facts, "create_user")!.calls, ["POST /new-user"])
})

test("a Flask app", () => {
  const facts = read(`from flask import Blueprint, request
bp = Blueprint("auth", __name__, url_prefix="/auth")

@bp.route("/login", methods=["GET", "POST"])
@limiter.limit("5/minute")
def login():
    row = db.execute("SELECT id FROM users WHERE email = ?", (request.form["email"],))
    return render_template("login.html")

@bp.route("/logout")
def logout(): return redirect("/")

if __name__ == "__main__":
    app.register_blueprint(bp)
`)
  assert.deepEqual(routes(facts), [
    "GET /auth/login > login",
    "POST /auth/login > login",
    "GET /auth/logout > logout",
  ])
  assert.deepEqual(item(facts, "login")!.tables, ["users"])
  assert.deepEqual(facts.mounts, [["", "bp"]])
  assert.deepEqual(item(facts, START)!.uses, ["bp"])
})

test("the addresses of a Django app", () => {
  const facts = read(
    `from django.urls import include, path
from . import views

router.register(r"posts", views.PostViewSet)

urlpatterns = [
    path("", views.index, name="index"),
    path("users/<int:pk>/", views.UserDetail.as_view()),
    path("api/", include("api.urls")),
    path("admin/", include(admin_urls)),
]
`,
    "shop/urls.py"
  )
  assert.deepEqual(routes(facts), [
    "ANY / > views.index",
    "ANY /users/<int:pk>/ > views.UserDetail",
    "ANY /posts > views.PostViewSet",
  ])
  assert.deepEqual(facts.mounts, [
    ["/api/", "api.urls"],
    ["/admin/", "admin_urls"],
  ])
})

test("classes, their methods and what they work with", () => {
  const facts = read(`class Repo:
    def find(self, id):
        return self.db.get(id)

class Orders(Base):
    """Everything about orders."""
    LIMIT = 5

    def __init__(self, repo):
        self.repo = Repo(db)

    @staticmethod
    def _check(order):
        return True

    async def place(self, order):
        self._check(order)
        return self.repo.find(order.id)
`)
  assert.deepEqual(
    facts.items.map(({ name, kind, shared }) => [name, kind, Boolean(shared)]),
    [
      ["Repo", "class", true],
      ["Repo.find", "method", true],
      ["Orders", "class", true],
      ["Orders.__init__", "method", false],
      ["Orders._check", "method", false],
      ["Orders.place", "method", true],
    ]
  )
  assert.equal(item(facts, "Orders")!.about, "Everything about orders.")
  assert.deepEqual(item(facts, "Orders.place")!.uses, [
    "Orders._check",
    "Repo.find",
  ])
})

test("a script says what happens when it runs", () => {
  const facts = read(`import csv

ROWS = [
    1,
    2,
]

def load(path):
    return list(csv.reader(open(path)))

def main():
    for row in load("a.csv"):
        print(row)

if __name__ == "__main__":
    main()
`)
  assert.deepEqual(
    facts.items.map(({ name, line, end }) => [name, line, end]),
    [
      ["ROWS", 3, 6],
      ["load", 8, 9],
      ["main", 11, 13],
      [START, 15, 16],
    ]
  )
  assert.deepEqual(item(facts, START)!.uses, ["main"])
  assert.deepEqual(item(facts, "main")!.uses, ["load"])
})

test("half-written and strange code never fails", () => {
  for (const source of [
    "",
    "def",
    "class (",
    "@",
    "@a(\n",
    "from . import",
    '"""',
    "if x:\n\ty",
    "\t\tdef a(): pass",
  ])
    assert.ok(read(source), source)
})
