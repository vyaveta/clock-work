import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { ignoresOf } from "./ignore"
import { filesFrom, guessName, projectName } from "./paste"

const paths = (text: string) => filesFrom(text).map(({ path }) => path)

describe("what a pasted text is", () => {
  it("guesses the language", () => {
    for (const [name, text] of [
      ["pasted.ts", 'import { db } from "./db"\nexport const a = 1'],
      [
        "pasted.ts",
        "const express = require('express')\nconst app = express()\napp.get('/', (req, res) => res.send('hi'))",
      ],
      ["pasted.tsx", "export function Page() {\n  return <div>Hi</div>\n}"],
      [
        "pasted.py",
        "from fastapi import FastAPI\napp = FastAPI()\n\n@app.get('/')\ndef home():\n    return {}",
      ],
      [
        "pasted.py",
        "import os\n\n# Reads it\ndef read(path):\n    return open(path).read()",
      ],
      ["schema.sql", "CREATE TABLE users (\n  id int primary key\n);"],
      ["schema.sql", "select * from users where id = 1"],
      ["schema.prisma", "model User {\n  id String @id\n}"],
      [
        "main.go",
        'package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("hi")\n}',
      ],
      ["main.rs", 'fn main() {\n    let a = 1;\n    println!("{}", a);\n}'],
      ["Shop.java", "import java.util.List;\n\npublic class Shop {\n}"],
      ["pasted.cs", "using System;\n\nnamespace Shop {\n  class A {}\n}"],
      ["pasted.php", "<?php\necho 'hi';"],
      ["pasted.rb", "class Shop\n  def open\n    1\n  end\nend"],
      ["package.json", '{\n  "name": "shop",\n  "scripts": {}\n}'],
      ["index.html", "<!doctype html>\n<html></html>"],
      [
        "README.md",
        "# My shop\n\nSells shoes.\n\n```ts\nimport a from 'a'\n```",
      ],
      [
        "README.md",
        "The system has a web app and an API. The API stores orders in Postgres.",
      ],
    ])
      assert.equal(guessName(text), name, text)
  })

  it("takes the fence off one that was copied with it", () => {
    assert.deepEqual(filesFrom("```ts\nexport const a = 1\n```"), [
      { path: "pasted.ts", text: "export const a = 1" },
    ])
    assert.deepEqual(filesFrom("  \n"), [])
  })

  it("takes apart what tools make of a whole folder", () => {
    // Repomix
    assert.deepEqual(
      filesFrom(
        'This file is a merged representation.\n<files>\n<file path="src/a.ts">\nexport const a = 1\n</file>\n\n<file path="src/b.ts">\nexport const b = "<file>"\n</file>\n</files>'
      ),
      [
        { path: "src/a.ts", text: "export const a = 1" },
        { path: "src/b.ts", text: 'export const b = "<file>"' },
      ]
    )
    // Gitingest
    const line = "=".repeat(48)
    assert.deepEqual(
      filesFrom(
        `Directory structure:\n└── shop/\n\n${line}\nFILE: README.md\n${line}\n# Shop\n\n\n${line}\nFILE: src/a.ts\n${line}\nexport const a = 1\n`
      ),
      [
        { path: "README.md", text: "# Shop" },
        { path: "src/a.ts", text: "export const a = 1" },
      ]
    )
    // Headings with blocks of code
    assert.deepEqual(
      paths(
        "## File: src/a.ts\n\n```ts\nexport const a = 1\n```\n\n**app/(shop)/[id]/page.tsx**\n```tsx\nexport default 1\n```"
      ),
      ["src/a.ts", "app/(shop)/[id]/page.tsx"]
    )
  })

  it("takes files apart that say how they are called", () => {
    assert.deepEqual(
      filesFrom(
        "// src/a.ts\nexport const a = 1\n\n// src/b.ts\nexport const b = 2\n"
      ),
      [
        { path: "src/a.ts", text: "export const a = 1" },
        { path: "src/b.ts", text: "export const b = 2" },
      ]
    )
    assert.deepEqual(paths("# app.py\nimport os\n\n# see login.py\nx = 1"), [
      "app.py",
    ])
    // Only a comment in the middle.
    assert.deepEqual(paths("const a = 1\n// src/b.ts\nconst b = 2"), [
      "pasted.ts",
    ])
  })

  it("never gives two files the same name", () => {
    assert.deepEqual(
      paths("// src/a.ts\nconst a = 1\n// src/a.ts\nconst b = 1"),
      ["src/a.ts", "src/a-2.ts"]
    )
  })

  it("finds a name for the project", () => {
    assert.equal(
      projectName([{ path: "package.json", text: '{ "name": "@acme/shop" }' }]),
      "shop"
    )
    assert.equal(
      projectName([
        { path: "README.md", text: "# The **Shop**\n\nText" },
        { path: "a.ts", text: "" },
      ]),
      "The Shop"
    )
    assert.equal(projectName([{ path: "src/login.ts", text: "" }]), "login.ts")
    assert.equal(projectName([{ path: "pasted.ts", text: "" }]), "My code")
  })
})

describe(".gitignore", () => {
  it("leaves out what git leaves out", () => {
    const ignores = ignoresOf(
      "# made by tools\n/dist\n*.log\nuploads/\n!keep.log\nlib/generated/prisma\ndocs/**/draft-?.md\ntmp/**\n\\#odd\n[Bb]in/\n"
    )
    for (const path of [
      "dist/a.js",
      "a.log",
      "deep/b.log",
      "uploads/a.ts",
      "src/uploads/a.ts",
      "lib/generated/prisma/client.ts",
      "docs/a/b/draft-1.md",
      "docs/draft-2.md",
      "tmp/a/b.ts",
      "#odd",
      "Bin/a.ts",
    ])
      assert.ok(ignores(path, false), path)
    for (const path of [
      "src/dist/a.js",
      "keep.log",
      "uploads",
      "lib/generated/other.ts",
      "docs/draft-10.md",
      "a.ts",
      "src/logs.ts",
    ])
      assert.ok(!ignores(path, false), path)
    assert.ok(ignores("uploads", true))
  })
})
