import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { checkSpokenChinese, checkTyped } from "./lib/answers"
import { toneChoice } from "./lib/exercises"
import { settled, splitWords } from "./lib/heteronyms"
import {
  asSpoken,
  joined,
  piecesOf,
  soundsOf,
  toneless,
  toneOf,
  typedPinyin,
  withTone,
} from "./lib/pinyin"
import type { Word } from "./types"

/** The same dice each time. */
const dice = (seed = 1) => {
  let state = seed
  return () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
}

describe("pinyin", () => {
  it("puts the mark on the right vowel", () => {
    const marked = [
      ["hao", 3, "hǎo"],
      ["gui", 4, "guì"],
      ["liu", 2, "liú"],
      ["dou", 1, "dōu"],
      ["nü", 3, "nǚ"],
      ["lüe", 4, "lüè"],
      ["mā", 5, "ma"],
    ] as const
    for (const [syllable, tone, right] of marked) {
      assert.equal(withTone(syllable, tone), right)
      assert.equal(toneOf(right), tone)
    }
    // The dots of ü aren't a tone.
    assert.equal(toneless("nǚ"), "nü")
  })

  it("understands it however it is typed", () => {
    const same = ["xué xí", "xuéxí", "Xue2 Xi2", "xue2xi2", " xué-xí "]
    assert.deepEqual([...new Set(same.map(typedPinyin))], ["xuéxí"])
    for (const typed of ["nv3er2", "nu:3 er2", "nǚ'ér"])
      assert.equal(typedPinyin(typed), "nǚér")
  })

  it("splits a word where it could be read wrong", () => {
    assert.equal(joined("xī ān"), "xī'ān")
    assert.equal(joined("nǚ ér"), "nǚ'ér")
    assert.equal(joined("péng you"), "péngyou")
  })

  it("puts a syllable above each character", () => {
    assert.deepEqual(piecesOf("学习", "xué xí"), [
      ["学", "xué"],
      ["习", "xí"],
    ])
    assert.deepEqual(piecesOf("好，谢谢", "hǎo xiè xie"), [
      ["好", "hǎo"],
      ["，"],
      ["谢", "xiè"],
      ["谢", "xie"],
    ])
    // One of them is missing, so nobody knows which belongs where.
    assert.deepEqual(piecesOf("好玩儿", "hǎo wán"), [["好玩儿", "hǎowán"]])
  })

  it("knows how tones change when they are said", () => {
    const said = (text: string, reading: string) =>
      soundsOf(asSpoken(piecesOf(text, reading))).join(" ")
    assert.equal(said("你好", "nǐ hǎo"), "ní hǎo")
    assert.equal(said("我很好", "wǒ hěn hǎo"), "wó hén hǎo")
    assert.equal(said("不是", "bù shì"), "bú shì")
    assert.equal(said("不好", "bù hǎo"), "bù hǎo")
    assert.equal(said("一个", "yī gè"), "yí gè")
    assert.equal(said("一天", "yī tiān"), "yì tiān")
    assert.equal(said("第一天", "dì yī tiān"), "dì yī tiān")
  })
})

describe("characters with several readings", () => {
  const read = (text: string) => {
    const at = text.indexOf("[")
    const letters = [...text.replace(/[[\]]/g, "")]
    return settled(letters, at, true)
  }

  it("goes by what is around them", () => {
    const sentences = {
      "他跑[得]很快": "de",
      "我[得]走了": "děi",
      "她[得]到了一本书": "dé",
      "慢慢[地]走": "de",
      "[地]上有水": "dì",
      "我吃[了]": "le",
      "我受不[了]": "liǎo",
      "我去[还]书": "huán",
      "他[还]在家": "hái",
      "路很[长]": "cháng",
      "孩子[长]大": "zhǎng",
      "我教[教]你": "jiāo",
      "两[只]猫": "zhī",
      "[只]有我": "zhǐ",
      "我睡[着]了": "zháo",
      "他看[着]我": "zhe",
      "我[都]知道": "dōu",
      "首[都]": "dū",
      "睡一[觉]": "jiào",
    }
    for (const [text, right] of Object.entries(sentences))
      assert.equal(read(text), right, text)
  })

  it("leaves everything else to the lists", () => {
    assert.equal(read("我[想]你"), undefined)
  })

  it("splits a sentence into the words that are learned first", () => {
    const levels: Record<string, number> = {
      带: 2,
      着: 1,
      手机: 1,
      着手: 7,
      机: 7,
      都会: 7,
      都: 1,
      会: 1,
      每天: 1,
      他: 1,
    }
    const split = (text: string) => {
      const letters = [...text]
      let at = 0
      return splitWords(letters, (word) => levels[word]).map((length) =>
        letters.slice(at, (at += length)).join("")
      )
    }
    assert.deepEqual(split("带着手机"), ["带", "着", "手机"])
    // A 都会 is a big city, which this isn't about.
    assert.deepEqual(split("他每天都会"), ["他", "每天", "都", "会"])
    // Nothing is lost of what no list has.
    assert.deepEqual(split("他！X"), ["他", "！", "X"])
  })
})

describe("answers in Mandarin", () => {
  const study: Word = {
    text: "学习",
    other: "學習",
    reading: "xué xí",
    kinds: ["verb"],
    meanings: ["to study"],
  }
  const hello: Word = {
    text: "你好",
    reading: "nǐ hǎo",
    kinds: [],
    meanings: ["hello"],
  }

  it("takes characters of both kinds, and pinyin", () => {
    for (const typed of ["学习", "學習", " 学习。", "xué xí", "xue2xi2"])
      assert.deepEqual(checkTyped(typed, study, true), { right: true }, typed)
    assert.equal(checkTyped("学生", study, true).right, false)
    assert.equal(checkTyped("", study, true).right, false)
  })

  it("shows the tones to someone who left them out", () => {
    assert.deepEqual(checkTyped("xuexi", study, true), {
      right: true,
      note: "With its tones it is xuéxí.",
    })
    const other = checkTyped("xue3 xi2", study, true)
    assert.equal(other.right, false)
    assert.match(other.note!, /tones are xuéxí/)
  })

  it("takes the tones as they are written, and as they are said", () => {
    assert.equal(checkTyped("ni3 hao3", hello, true).right, true)
    assert.equal(checkTyped("ni2 hao3", hello, true).right, true)
    assert.equal(checkTyped("ni4 hao3", hello, true).right, false)
  })

  it("takes what it means, and the others that sound like it", () => {
    const he = { ...study, text: "他", other: undefined, reading: "tā" }
    he.meanings = ["he; him"]
    const twins = [{ ...he, text: "她", meanings: ["she; her"] }]
    const check = (typed: string) => checkTyped(typed, he, true, twins)
    assert.deepEqual(check("him"), { right: true })
    for (const typed of ["she", "她"])
      assert.deepEqual(check(typed), {
        right: true,
        note: "她 sounds the same. This time it was 他.",
      })
    assert.equal(check("they").right, false)
    assert.equal(check("我").right, false)
  })

  it("goes by the sound of what was said aloud", () => {
    const wanted = piecesOf("他很好", "tā hěn hǎo")
    // The browser can't hear whether it is a he or a she.
    const heard = checkSpokenChinese(wanted, piecesOf("她很好", "tā hěn hǎo"))
    assert.deepEqual(heard, {
      right: true,
      parts: [
        { text: "他", heard: true },
        { text: "很", heard: true },
        { text: "好", heard: true },
      ],
    })
  })

  it("hears another tone in a short word", () => {
    const buy = piecesOf("买", "mǎi")
    const { right, note } = checkSpokenChinese(buy, piecesOf("卖", "mài"))
    assert.equal(right, true)
    assert.match(note!, /heard mài, and this is mǎi/)
    assert.equal(checkSpokenChinese(buy, piecesOf("书", "shū")).right, false)
    // It says nothing about the tones when they were right, and something came after them.
    const you = checkSpokenChinese(
      piecesOf("你", "nǐ"),
      piecesOf("你好", "nǐ hǎo")
    )
    assert.equal(you.right, true)
    assert.equal(you.note, undefined)
  })
})

describe("choosing tones", () => {
  it("asks about one syllable with all four", () => {
    assert.deepEqual(toneChoice("mǎi", dice()), {
      options: ["māi", "mái", "mǎi", "mài"],
      right: 2,
    })
  })

  it("mixes the tones of longer words, and leaves light syllables alone", () => {
    for (let seed = 1; seed < 40; seed++) {
      const { options, right } = toneChoice("péng you", dice(seed))!
      assert.equal(options[right], "péngyou")
      assert.equal(new Set(options).size, options.length)
      assert.ok(options.length >= 3)
      assert.ok(options.every((one) => one.endsWith("you")))
    }
  })

  it("has nothing to ask about light and very long words", () => {
    assert.equal(toneChoice("ma", dice()), null)
    assert.equal(toneChoice("yī lù píng ān ba", dice()), null)
  })
})
