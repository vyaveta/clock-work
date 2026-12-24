import assert from "node:assert/strict"
import { describe, it } from "node:test"
import commons from "../data/recordings.json"
import { languageOf } from "../lib/catalog"
import { tilesOf } from "../lib/exercises"
import { SPEAKERS } from "../lib/recordings"
import { judgeFor, readChinese } from "./chinese"
import { tileSounds } from "./recordings"

describe("the sounds of a sentence", () => {
  /** The names of the files that say each word. */
  async function soundsOf(id: string, text: string) {
    const language = languageOf(id)!
    const { words } = await judgeFor(1)
    const tiles = tilesOf(
      {
        id: 1,
        text,
        translation: "",
        by: "",
        pieces: await readChinese(text),
        words: words(text),
      },
      language.speech
    )
    return Object.entries(await tileSounds(language, tiles)).map(
      ([key, urls]) =>
        `${key}: ${urls.map((url) => decodeURIComponent(url.split("/").at(-1)!)).join(" ")}`
    )
  }

  it("are there for whole words, single characters and light ones", async () => {
    assert.deepEqual(await soundsOf("zh", "你什么时候读书？"), [
      "你 nǐ: cmn-ni3.mp3",
      "什么 shén me: cmn-什么.mp3",
      "时候 shí hou: cmn-时候.mp3",
      "读书 dú shū: cmn-读书.mp3",
    ])
    // Nobody was recorded saying 个 lightly, as in 这个.
    assert.deepEqual(await soundsOf("zh", "这个好吗？"), [
      "这 zhè: cmn-zhe4.mp3",
      "个 ge: cmn-ge4.mp3",
      "好 hǎo: cmn-hao3.mp3",
      "吗 ma: Zh-ma.ogg.mp3",
    ])
  })

  it("are the same in traditional characters", async () => {
    assert.deepEqual(await soundsOf("zh-Hant", "你什麼時候讀書？"), [
      "你 nǐ: cmn-ni3.mp3",
      "什麼 shén me: cmn-什么.mp3",
      "時候 shí hou: cmn-时候.mp3",
      "讀書 dú shū: cmn-读书.mp3",
    ])
  })

  it("aren't known ahead in other languages", async () => {
    assert.deepEqual(await soundsOf("es", "Leo un libro."), [])
  })

  it("are all by somebody the page names", () => {
    for (const [by] of commons.credits)
      for (const name of by.replace(" (Shtooka)", "").split(/[,，]\s*/))
        assert.ok(SPEAKERS.includes(name), name)
  })
})
