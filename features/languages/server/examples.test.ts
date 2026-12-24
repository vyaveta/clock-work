import assert from "node:assert/strict"
import { describe, it } from "node:test"
import data from "../data/examples-cmn.json"
import { languageOf } from "../lib/catalog"
import { examplesAhead } from "./examples"
import { gradedList } from "./graded"

const simplified = languageOf("zh")!
const traditional = languageOf("zh-Hant")!

describe("the examples that come with the app", () => {
  it("have their word in them, and say who wrote them", () => {
    for (const [word, lines] of Object.entries(data)) {
      assert.ok(lines.length > 0, word)
      for (const [id, by, simple, other, english] of lines) {
        const which = `${word}: ${simple}`
        // Below zero are those that were written for the app.
        assert.ok(Number.isInteger(id) && english, which)
        assert.equal(Number(id) > 0, by !== "", which)
        assert.ok(String(simple).includes(word), which)
        assert.notEqual(simple, other, which)
        assert.doesNotMatch(String(simple), /[\s,.?!A-Za-z]/, which)
      }
      const ids = lines.map(([id]) => id)
      assert.equal(new Set(ids).size, ids.length, `${word} has one twice`)
    }
  })

  it("are there for every word of the first three levels", async () => {
    for (const level of [0, 1, 2]) {
      const words = await gradedList(simplified, level)
      const found = await examplesAhead(simplified, words)
      assert.deepEqual(
        words.filter(({ text }) => !found.has(text)).map(({ text }) => text),
        [],
        `HSK ${level + 1}`
      )
    }
  })

  it("come in the characters somebody learns", async () => {
    const [simple, other] = await Promise.all(
      [simplified, traditional].map(async (language) => {
        const words = await gradedList(language, 0)
        const found = await examplesAhead(language, words)
        const word = words.find(({ text }) => /^(学习|學習)$/.test(text))!
        return found.get(word.text)!
      })
    )
    assert.deepEqual(
      simple.map(({ id }) => id),
      other.map(({ id }) => id)
    )
    assert.ok(simple.every(({ text }) => text.includes("学习")))
    assert.ok(other.every(({ text }) => text.includes("學習")))
  })
})
