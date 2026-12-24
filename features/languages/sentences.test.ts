import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  furigana,
  judgeByList,
  judgeBySigns,
  numberedPieces,
  readSentences,
  searchFor,
  type Tatoeba,
} from "./lib/sentences"
import {
  countWords,
  inWords,
  marked,
  phrasesOf,
  placeOf,
  tokensOf,
} from "./lib/tokens"
import type { Piece } from "./types"

type Item = NonNullable<Tatoeba["data"]>[number]

let made = 0
const item = (text: string, translation: string, more: Item = {}): Item => ({
  id: ++made,
  text,
  license: "CC BY 2.0",
  owner: "Ada",
  translations: translation ? [{ text: translation, is_direct: true }] : [],
  ...more,
})

describe("reading the examples of Tatoeba", () => {
  const casa = { text: "casa", meanings: ["house"] }
  const read = (...data: Item[]) =>
    readSentences({ data }, { word: casa, speech: "es-ES", count: 3 }).map(
      ({ text }) => text
    )

  it("keeps those that may be passed on and have a translation", () => {
    assert.deepEqual(
      read(
        item("Mi casa es grande.", "My house is big."),
        item("La casa es suya.", "The house is theirs.", {
          license: "CC BY-NC-ND 3.0",
        }),
        item("Esta casa es vieja.", "The house is old.", { license: null }),
        item("Una casa bonita.", ""),
        item("Vivo en una casa.", "I live in a house.", { license: "CC0 1.0" })
      ).sort(),
      ["Mi casa es grande.", "Vivo en una casa."]
    )
  })

  it("puts the best example first", () => {
    const [first, ...rest] = read(
      item(
        "Cuando por fin llegaron a la casa de sus abuelos, ya era de noche y nadie les abrió la puerta.",
        "When they finally reached their grandparents' house, it was night and nobody opened."
      ),
      // It is another word that is in there.
      item("El hombre se casará en mayo.", "The man will marry in May."),
      item("Vivimos en una casa pequeña.", "We live in a small house."),
      item("—Casa —dijo.", "“Home,” she said.")
    )
    assert.equal(first, "Vivimos en una casa pequeña.")
    assert.equal(rest.length, 2)
  })

  it("prefers sentences without foreign names, but for Tom", () => {
    const item = (id: number, text: string, translation: string) => ({
      id,
      text,
      license: "CC BY 2.0 FR",
      translations: [{ text: translation, is_direct: true }],
    })
    const found = readSentences(
      {
        data: [
          item(1, "什么是Facebook？", "What's Facebook?"),
          item(2, "Tom是我的老师。", "Tom is my teacher."),
        ],
      },
      { word: { text: "是", meanings: ["to be"] }, speech: "zh-CN", count: 2 }
    )
    assert.deepEqual(
      found.map(({ id }) => id),
      [2, 1]
    )
  })

  it("leaves out doubles, and what isn't for a lesson", () => {
    assert.deepEqual(
      read(
        item("La casa es roja.", "The house is red."),
        item("La casa es roja", "The house is red!"),
        item("La casa del nazi.", "The nazi's house.")
      ),
      ["La casa es roja."]
    )
  })

  it("says who wrote it, and gives the other kind of characters", () => {
    const data = [
      item("我在學習。", "I am studying.", {
        script: "Hant",
        owner: null,
        transcriptions: [
          { script: "Hans", text: "我在学习。" },
          {
            script: "Latn",
            text: "Wo3 zai4 xue2xi2.",
            needsReview: false,
          },
        ],
      }),
    ]
    const [sentence] = readSentences(
      { data },
      {
        word: { text: "学习", meanings: ["to study"] },
        speech: "zh-CN",
        count: 3,
        script: "Hans",
      }
    )
    assert.equal(sentence.text, "我在学习。")
    assert.equal(sentence.by, "Tatoeba")
    assert.deepEqual(sentence.pieces, [
      ["我", "wǒ"],
      ["在", "zài"],
      ["学", "xué"],
      ["习", "xí"],
      ["。"],
    ])
  })

  it("prefers easy sentences when somebody can tell", () => {
    const data = [
      item("法官吃饭。", "The judge eats."),
      item("我们吃饭。", "We eat."),
    ]
    const [first] = readSentences(
      { data },
      {
        word: { text: "吃饭", meanings: ["to eat"] },
        speech: "zh-CN",
        count: 1,
        script: "Hans",
        judge: {
          words: (text) => [text.slice(0, 2), "吃饭", "。"],
          hardness: (text) => (text.includes("法官") ? 4 : 0),
        },
      }
    )
    assert.equal(first.text, "我们吃饭。")
  })

  it("tells by the words how easy a sentence is", () => {
    const list = ["la", "eau", "l'", "je", "bois", "de"]
    /** Nonsense, but a word of its own for each number. */
    const word = (at: number) =>
      "mot" + [...String(at)].map((digit) => "abcdefghij"[+digit]).join("")
    const filler = Array.from({ length: 6000 }, (_, at) => word(at))
    const { hardness } = judgeByList([...list, ...filler, "robinet"], "fr-FR")
    assert.equal(hardness("Je bois de l'eau."), 0)
    assert.equal(hardness(`Je bois 3 ${word(2)}.`), 0)
    // Ever rarer words, and one that isn't among them at all.
    assert.equal(hardness(word(1500)), 1)
    assert.equal(hardness(word(3000)), 2)
    assert.equal(hardness("Robinet"), 3)
    assert.equal(hardness("Je bois du xérès."), 8)
  })

  it("tells by the signs where words have many forms", () => {
    const levels = [["食べる", "水"], ["野菜"], ["経済"]]
    const beginner = judgeBySigns(levels, 0, "ja-JP")
    assert.equal(beginner.hardness("水を飲みたい。"), 3)
    assert.equal(beginner.hardness("食べました。"), 0)
    assert.equal(beginner.hardness("野菜を食べます。"), 2)
    assert.equal(judgeBySigns(levels, 1, "ja-JP").hardness("野菜"), 0)
    assert.equal(beginner.words("水を飲む").join(""), "水を飲む")
  })

  it("reads what stands above Japanese and Chinese", () => {
    assert.deepEqual(furigana("[私|わたし]は[日本|に|ほん]に[行|い]く。"), [
      ["私", "わたし"],
      ["は"],
      ["日", "に"],
      ["本", "ほん"],
      ["に"],
      ["行", "い"],
      ["く。"],
    ])
    assert.deepEqual(numberedPieces("你好！", "Ni3 hao3!"), [
      ["你", "nǐ"],
      ["好", "hǎo"],
      ["！"],
    ])
    // It belongs to another sentence.
    assert.equal(numberedPieces("你好吗？", "Ni3 hao3!"), null)
  })

  it("asks for the word itself, or for its forms too", () => {
    assert.equal(searchFor("casa"), "=casa")
    assert.equal(searchFor("casa", false), "casa")
    assert.equal(searchFor("por favor"), '"=por =favor"')
    assert.equal(searchFor("学习"), '"学习"')
    assert.equal(searchFor("¿qué?"), "=qué")
  })
})

describe("the words of a sentence", () => {
  const phrases = (text: string) =>
    phrasesOf(tokensOf(text, "ja"))
      .filter(({ word }) => word)
      .map((token) => token.text)

  it("are phrases in Japanese, as its particles are nothing alone", () => {
    assert.deepEqual(phrases("友達と映画を見ました。"), [
      "友達と",
      "映画を",
      "見ました",
    ])
    assert.deepEqual(phrases("私は学生です。"), ["私は", "学生です"])
  })

  it("are found only where they stand by themselves", () => {
    const place = (text: string, word: string, speech = "es-ES") =>
      placeOf({ text }, word, speech)
    assert.equal(place("La casa es mía.", "casa"), 3)
    assert.equal(place("Casa y jardín", "casa"), 0)
    assert.equal(place("Se casaron ayer.", "casa"), -1)
    // The word is 話, and here it is a part of 話せる.
    assert.equal(place("日本語が話せる。", "話", "ja-JP"), -1)
    assert.equal(place("いい話ですね。", "話", "ja-JP"), 2)
  })

  it("are marked in their sentence, with the readings above them", () => {
    const show = (text: string, word: string, pieces?: Piece[]) =>
      marked({ text, pieces }, word, "zh-CN")
        .map(({ piece: [part], hit }) => (hit ? `<${part}>` : part))
        .join("")
    assert.equal(show("Una casa.", "casa"), "Una <casa>.")
    assert.equal(
      show("我学习。", "学习", [
        ["我", "wǒ"],
        ["学", "xué"],
        ["习", "xí"],
        ["。"],
      ]),
      "我<学><习>。"
    )
    assert.equal(show("Nada.", "casa"), "Nada.")
  })

  it("can be pressed one by one, and lose nothing", () => {
    const pieces: Piece[] = [["你", "nǐ"], ["好", "hǎo"], ["！Anna "]]
    const words = inWords(
      { text: "你好！Anna ", words: ["你好", "！", "Anna", " "], pieces },
      "zh-CN"
    )
    assert.deepEqual(words, [
      {
        text: "你好",
        word: true,
        pieces: [
          ["你", "nǐ"],
          ["好", "hǎo"],
        ],
      },
      { text: "！", word: false, pieces: [["！"]] },
      { text: "Anna", word: true, pieces: [["Anna"]] },
      { text: " ", word: false, pieces: [[" "]] },
    ])
  })

  it("are counted for languages that nobody made a list for", () => {
    const words = countWords(
      [
        "Tom ass den Apfel.",
        "Der Apfel ist rot.",
        "Der Hund ist 3 Jahre alt.",
        "Tom ist da.",
      ],
      "de"
    )
    assert.deepEqual(words, ["ist", "Apfel", "der"])
  })
})
