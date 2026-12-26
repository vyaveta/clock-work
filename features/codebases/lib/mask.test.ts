import assert from "node:assert/strict"
import { test } from "node:test"
import {
  commentsAbove,
  lineAt,
  lineStarts,
  maskCode,
  plainComment,
  shorten,
  textAt,
  type Style,
} from "./mask"

const JS: Style = { slash: true, quotes: `"'`, backtick: "code", regex: true }
const masked = (source: string, style = JS) => maskCode(source, style).code

test("comments and texts are blank, and everything keeps its place", () => {
  const source = `const a = "import x" // import y\n/* { */ call('it\\'s')`
  const code = masked(source)
  assert.equal(code.length, source.length)
  assert.equal(code, `const a = "        "            \n        call('     ')`)
})

test("code inside of a template stays code", () => {
  assert.equal(
    masked("`a ${b(`c ${d} e`)} f` + g"),
    "`  ${b(`  ${d}  `)}  ` + g"
  )
  assert.equal(masked("`${{ a: 1 }.a} x`;y"), "`${{ a: 1 }.a}  `;y")
})

test("a regular expression isn't a comment, and a division isn't one of them", () => {
  assert.equal(masked(`x.replace(/\\/\\/"/g, y)`), `x.replace(/     /g, y)`)
  assert.equal(masked("const a = b / c / d // e"), "const a = b / c / d     ")
  assert.equal(masked("return /[/'\"]/.test(a)"), "return /     /.test(a)")
})

test("an apostrophe in what a page says doesn't start a text", () => {
  const source = `<p>Don't stop</p>\n<b title="x">it's {name}</b>`
  assert.equal(
    masked(source),
    `<p>Don't stop</p>\n<b title=" ">it's {name}</b>`
  )
})

test("an address isn't a comment", () => {
  assert.equal(masked("<a>https://x.y</a>"), "<a>https://x.y</a>")
})

test("Python's long texts are blank as well", () => {
  const style: Style = { hash: true, quotes: `"'`, triple: true }
  assert.equal(
    masked(`def a():\n  """Reads "it".\n  import b"""\n  c = '#d' # e`, style),
    `def a():\n  """           \n          """\n  c = '  '    `
  )
})

test("something that never ends doesn't hang", () => {
  assert.equal(masked("`never"), "`     ")
  assert.equal(masked("/* never").trim(), "")
  assert.equal(masked(`"never\nb`), `"never\nb`)
})

test("lines are counted from 1", () => {
  const starts = lineStarts("a\nbc\n\nd")
  assert.deepEqual(starts, [0, 2, 5, 6])
  assert.deepEqual(
    [0, 1, 2, 4, 5, 6, 99].map((place) => lineAt(starts, place)),
    [1, 1, 2, 2, 3, 4, 4]
  )
})

test("the parts of a template that change are stars", () => {
  assert.equal(textAt("`/users/${user.id}/posts`", 0), "/users/*/posts")
  assert.equal(textAt("'/a'", 0), "/a")
  assert.equal(textAt("'never", 0), "")
})

test("a comment is told in one or two sentences", () => {
  assert.equal(
    plainComment("/** Finds a user.\n * @param id theirs */"),
    "Finds a user."
  )
  assert.equal(
    plainComment("// Keeps it\n// for a day."),
    "Keeps it for a day."
  )
  assert.equal(plainComment("/* eslint-disable no-console */"), "")
  assert.equal(plainComment("// Copyright 2026 Someone"), "")
  assert.equal(plainComment("// const old = run();"), "")
  assert.equal(plainComment("# ----------"), "")
})

test("a long text ends with a whole word", () => {
  assert.equal(shorten("one two three", 40), "one two three")
  assert.equal(shorten("one two three four", 12), "one two…")
  assert.equal(shorten("First one. Second one is long", 20), "First one.")
  const cut = shorten("😀".repeat(20), 10)
  assert.ok(cut.isWellFormed())
})

test("a comment belongs to what is right under it", () => {
  const source = `// About the file.\n\n// About a.\nconst a = 1\n\nconst b = 2`
  const { comments } = maskCode(source, JS)
  const above = commentsAbove(source, comments)
  assert.equal(above.of(source.indexOf("const a")), "About a.")
  assert.equal(above.of(source.indexOf("const b")), "")
  assert.equal(
    above.header(source.indexOf("const a"), false),
    "About the file."
  )
})
