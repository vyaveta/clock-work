import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { languageOf, levelOf } from "./lib/catalog"
import { REMEMBERED, SCENES, sceneOf } from "./lib/scenes"
import { readReply, talkMessage, talkPrompt } from "./lib/talk"
import type { TalkTurn } from "./types"

const prompt = (
  id: string,
  { scene = "food", known = 0, words = [] as string[] } = {}
) => {
  const language = languageOf(id)!
  return talkPrompt({
    language,
    scene: sceneOf(scene)!,
    level: levelOf(language, "1"),
    known,
    words,
  })
}

describe("what Pika is told", () => {
  it("has the scene, what to manage in it, and words that were learned", () => {
    const text = prompt("zh", { words: ["茶", "买单"] })
    assert.match(text, /practise Mandarin Chinese/)
    assert.match(text, /waiter of a small restaurant/)
    assert.match(text, /1\. Order something to eat\n2\. Order something to dr/)
    assert.match(text, /茶, 买单/)
    assert.match(text, /words of HSK 1/)
  })

  it("asks for the right characters, and for no pinyin", () => {
    assert.match(prompt("zh"), /in simplified characters/)
    assert.match(prompt("zh-Hant"), /in traditional characters/)
    assert.match(prompt("zh"), /Never write pinyin/)
    assert.doesNotMatch(prompt("zh"), /"reading"/)
    assert.doesNotMatch(prompt("es"), /pinyin|characters/)
  })

  it("asks how a line is read only where the letters don't say it", () => {
    assert.match(prompt("ja"), /"reading": ".*hiragana/)
    assert.match(prompt("ru"), /"reading": ".*Latin letters/)
    assert.doesNotMatch(prompt("es"), /"reading"/)
  })

  it("asks for no English about English", () => {
    assert.match(prompt("es"), /"translation"/)
    assert.doesNotMatch(prompt("en"), /"translation"/)
  })

  it("goes by how many words someone knows", () => {
    assert.match(prompt("es", { known: 50 }), /beginner/)
    assert.match(prompt("es", { known: 900 }), /knows? the basics/)
    assert.match(prompt("es", { known: 5000 }), /fairly fluent/)
  })

  it("has nothing to manage when they just talk", () => {
    const text = prompt("es", { scene: "free" })
    assert.doesNotMatch(text, /want to manage/)
    assert.match(text, /"reached" stays \[\]/)
  })

  it("is there for every scene", () => {
    assert.equal(new Set(SCENES.map(({ id }) => id)).size, SCENES.length)
    for (const { id, part } of SCENES)
      assert.ok(prompt("es", { scene: id }).includes(part))
    assert.equal(sceneOf("moon"), undefined)
  })
})

describe("the conversation as the AI gets it", () => {
  it("begins with nothing to correct", () => {
    assert.match(talkMessage([]), /you speak first/)
  })

  it("says who said what, and leaves out what is long ago", () => {
    const turns = Array.from(
      { length: 20 },
      (_, index): TalkTurn => ({
        who: index % 2 ? "you" : "pika",
        text: `line ${index}.`,
      })
    )
    const message = talkMessage(turns)
    assert.match(message, /You: line 18\.\nLearner: line 19\.\n\nSay your next/)
    assert.equal(message.match(/line \d+\./g)!.length, REMEMBERED)
    assert.doesNotMatch(message, /line 5\./)
  })

  it("cuts a line that goes on and on", () => {
    const message = talkMessage([{ who: "you", text: "la ".repeat(2000) }])
    assert.ok(message.length < 900)
  })
})

describe("reading what the AI answered", () => {
  const read = (
    answer: string | object,
    { id = "zh", last = "我要面条" as string | null, goals = 3 } = {}
  ) =>
    readReply(typeof answer === "string" ? answer : JSON.stringify(answer), {
      language: languageOf(id)!,
      goals,
      last,
    })
  const whole = {
    say: "好的，一碗面条。",
    translation: "All right, a bowl of noodles.",
    correction: { better: "我想要一碗面条。", why: "Noodles are counted." },
    ideas: [
      { text: "我想喝茶。", translation: "I'd like tea." },
      { text: "谢谢！", translation: "Thanks!" },
    ],
    reached: [1],
  }

  it("takes an answer in the right form", () => {
    assert.deepEqual(read(whole), {
      say: {
        text: "好的，一碗面条。",
        reading: "",
        translation: "All right, a bowl of noodles.",
      },
      judged: true,
      correction: {
        text: "我想要一碗面条。",
        reading: "",
        why: "Noodles are counted.",
      },
      ideas: [
        { text: "我想喝茶。", reading: "", translation: "I'd like tea." },
        { text: "谢谢！", reading: "", translation: "Thanks!" },
      ],
      reached: [0],
    })
  })

  it("leaves out what some models put around it", () => {
    const said = read(
      "```json\n" +
        JSON.stringify({ ...whole, say: "You: *好的* (hǎo de)，一碗面条。" }) +
        "\n```"
    )
    assert.equal(said?.say.text, "好的，一碗面条。")
    assert.equal(
      read({ say: "你好！（微笑）" }, { last: null })?.say.text,
      "你好！"
    )
  })

  it("saves the line from an answer that was cut off", () => {
    const cut = JSON.stringify(whole).slice(0, 60)
    const said = read(cut)!
    assert.equal(said.say.text, "好的，一碗面条。")
    assert.deepEqual(said.ideas, [])
    // It never got to say whether the learner was right.
    assert.equal(said.judged, false)
    assert.equal(said.correction, null)
  })

  it("takes plain words, but not in another language", () => {
    assert.equal(read("好的！你要喝什么？")?.say.text, "好的！你要喝什么？")
    assert.equal(read("Sure! Here is my next line."), null)
    assert.equal(read(""), null)
    assert.equal(read({ say: "OK, what else?" }), null)
    assert.equal(
      read("Muy bien. ¿Algo más?", { id: "es" })?.say.text,
      "Muy bien. ¿Algo más?"
    )
  })

  it("corrects nothing when it only says the same again", () => {
    const same = { ...whole, correction: { better: "我要面条。", why: "…" } }
    const said = read(same)!
    assert.equal(said.correction, null)
    assert.equal(said.judged, true)
    // Nobody said anything yet.
    const first = read(whole, { last: null })!
    assert.equal(first.correction, null)
    assert.equal(first.judged, false)
  })

  it("believes only in goals that are there", () => {
    const reached = (list: unknown) =>
      read({ ...whole, reached: list })!.reached
    assert.deepEqual(reached([3, 1, 1, 7, 0, "2", "x"]), [0, 1, 2])
    assert.deepEqual(reached("all"), [])
  })

  it("has up to three ideas, each of them once and in the language", () => {
    const ideas = ["谢谢！", "谢谢！", "Thank you", "再见。", "好。", "不要。"]
    assert.deepEqual(
      read({
        ...whole,
        ideas: ideas.map((text) => ({ text })),
      })!.ideas.map(({ text }) => text),
      ["谢谢！", "再见。", "好。"]
    )
  })

  it("shows how it is read where that is of use", () => {
    const line = { say: "お飲み物は？", reading: "おのみもの は？" }
    assert.equal(read(line, { id: "ja" })?.say.reading, "おのみもの は？")
    const spanish = { say: "¿Y para beber?", reading: "ee pa-ra be-ber" }
    assert.equal(read(spanish, { id: "es" })?.say.reading, "")
  })
})
