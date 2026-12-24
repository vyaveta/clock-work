import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { Speaker } from "@/features/documents/server/answer"
import { LearningError } from "@/features/learning/server/errors"
import { fail, type Failure } from "@/features/pika/lib/chain"
import { languageOf } from "../lib/catalog"
import { readReply } from "../lib/talk"
import { firstReply } from "./talk"

const speaker = (provider: Speaker["provider"], name: string): Speaker => ({
  provider,
  name,
  credentialId: "key",
  model: "model",
})
const GEMINI = speaker("gemini", "Gemini")
const GROQ = speaker("groq", "Groq")

const words = (...pieces: string[]) =>
  async function* () {
    yield* pieces
  }

/** What is said in the end. `script`: what each service answers. */
async function ask(
  script: Partial<Record<Speaker["provider"], () => AsyncGenerator<string>>>,
  speakers = [GEMINI, GROQ]
) {
  const failed: string[] = []
  const answer = firstReply(
    speakers,
    ({ provider }) => script[provider]!(),
    (text) =>
      readReply(text, { language: languageOf("zh")!, goals: 0, last: null }),
    {
      until: Date.now() + 9000,
      onFailure: ({ name }, { reason }: Failure) =>
        void failed.push(`${name}: ${reason}`),
    }
  )
  try {
    const { by, said, note } = await answer
    return { by: by.name, text: said.say.text, note, failed }
  } catch (error) {
    assert.ok(error instanceof LearningError)
    return { trouble: error.message, status: error.status, failed }
  }
}

describe("getting Pika's next line", () => {
  it("puts it together as it comes in", async () => {
    assert.deepEqual(await ask({ gemini: words('{"say":"你', '好！"}') }), {
      by: "Gemini",
      text: "你好！",
      note: "",
      failed: [],
    })
  })

  it("asks the next AI when one has run out, and says so", async () => {
    const found = await ask({
      gemini: async function* () {
        yield* []
        throw fail("quota", "Gemini's free allowance for today is used up.")
      },
      groq: words('{"say":"你好！"}'),
    })
    assert.equal(found.by, "Groq")
    assert.match(found.note!, /switched to Groq/)
    assert.deepEqual(found.failed, ["Gemini: quota"])
  })

  it("asks the next one as well when an answer makes no sense", async () => {
    const found = await ask({
      gemini: words("Sure, let's practise!"),
      groq: words("你好！"),
    })
    assert.equal(found.by, "Groq")
    assert.equal(found.text, "你好！")
    // It can't say Chinese today, but it hasn't run out.
    assert.deepEqual(found.failed, [])
  })

  it("says why when nobody has an answer", async () => {
    assert.deepEqual(await ask({ gemini: words("Hello!") }, [GEMINI]), {
      trouble: "Pika lost the thread. Try again.",
      status: 503,
      failed: [],
    })
    const both = async function* () {
      yield* []
      throw fail("quota", "Used up for today.")
    }
    const found = await ask({ gemini: both, groq: both })
    assert.equal(found.trouble, "Used up for today.")
    assert.deepEqual(found.failed, ["Gemini: quota", "Groq: quota"])
  })
})
