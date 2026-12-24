import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"
import { askJson, askText, SourceError } from "./web"

const real = globalThis.fetch
afterEach(() => {
  globalThis.fetch = real
})

/** Answers every request with `answer`, and counts them. */
function stand(answer: () => Promise<Response>) {
  const asked: string[] = []
  globalThis.fetch = async (address) => {
    asked.push(String(address))
    return answer()
  }
  return asked
}

// Each has a host of its own, as what is known about one is kept.
describe("asking the free sources", () => {
  it("gives what they answer, and null for what they don't have", async () => {
    stand(async () => new Response('{"word":"hola"}'))
    assert.deepEqual(await askJson("https://one.test/a"), { word: "hola" })
    stand(async () => new Response("", { status: 404 }))
    assert.equal(await askText("https://one.test/b"), null)
  })

  it("asks two things at a time", async () => {
    let running = 0
    let most = 0
    const asked = stand(async () => {
      most = Math.max(most, ++running)
      await new Promise((next) => setTimeout(next, 5))
      running--
      return new Response("fine")
    })
    await Promise.all(
      [1, 2, 3, 4, 5].map((n) => askText(`https://two.test/${n}`))
    )
    assert.equal(asked.length, 5)
    assert.equal(most, 2)
  })

  it("leaves one alone that has had enough", async () => {
    const asked = stand(
      async () =>
        new Response("", { status: 429, headers: { "retry-after": "60" } })
    )
    await assert.rejects(askText("https://three.test/a"), SourceError)
    await assert.rejects(askText("https://three.test/b"), SourceError)
    assert.equal(asked.length, 1)
  })

  it("doesn't let everybody wait for one that is away", async () => {
    const asked = stand(async () => {
      await new Promise((next) => setTimeout(next, 5))
      throw new TypeError("fetch failed")
    })
    const all = await Promise.allSettled(
      [1, 2, 3, 4, 5, 6].map((n) => askText(`https://four.test/${n}`))
    )
    assert.ok(all.every(({ status }) => status === "rejected"))
    // The two that were on their way.
    assert.equal(asked.length, 2)
    // Others are asked as ever.
    const others = stand(async () => new Response("fine"))
    assert.equal(await askText("https://five.test/a"), "fine")
    assert.equal(others.length, 1)
  })
})
