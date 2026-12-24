import assert from "node:assert/strict"
import { describe, it } from "node:test"
import firstWords from "./data/first-words.json"
import hsk1 from "./data/hsk-1.json"
import hsk2 from "./data/hsk-2.json"
import hsk3 from "./data/hsk-3.json"
import hsk4 from "./data/hsk-4.json"
import hsk5 from "./data/hsk-5.json"
import hsk6 from "./data/hsk-6.json"
import hsk7 from "./data/hsk-7.json"
import jlpt5 from "./data/jlpt-n5.json"
import {
  findLanguages,
  languageCalled,
  isLatin,
  LANGUAGES,
  languageOf,
  levelOf,
  levelsOf,
  POPULAR,
  scriptOf,
  wordsBefore,
} from "./lib/catalog"
import { readEntry, shorten, unmarked, type Dictionary } from "./lib/entry"
import { patternsFor } from "./lib/find"
import { romaji, sameSound } from "./lib/kana"
import { UNLISTED } from "./lib/names"
import { hasHan, syllablesOf, toneOf, withTone } from "./lib/pinyin"
import { readRecordings, recordingNamed, saysWord } from "./lib/recordings"
import { rubyOf } from "./lib/ruby"
import { translationsIn } from "./lib/translations"
import {
  fits,
  googleVoice,
  sayable,
  shortName,
  voicesOf,
  type Voice,
} from "./lib/voices"
import {
  barer,
  cyrillic,
  readLine,
  searchWords,
  traditional,
} from "./lib/word-list"

const language = (id: string) => languageOf(id)!
const hsk = [hsk1, hsk2, hsk3, hsk4, hsk5, hsk6, hsk7].flat()

describe("the languages", () => {
  it("are each there once, with what they need", () => {
    assert.equal(new Set(LANGUAGES.map(({ id }) => id)).size, LANGUAGES.length)
    for (const one of LANGUAGES) {
      assert.ok(one.name && one.own && one.dictionary, one.id)
      assert.match(one.sentences, /^[a-z]{3}$/, one.id)
      assert.ok(levelsOf(one).length, one.id)
      assert.doesNotThrow(() => new Intl.Locale(one.speech), one.id)
    }
    assert.ok(POPULAR.every(Boolean))
  })

  it("are found by their name in English and in their own", () => {
    const first = (query: string) => findLanguages(query)[0]?.id
    assert.equal(first("mandarin"), "zh")
    assert.equal(first("Español"), "es")
    assert.equal(first("espanol"), "es")
    assert.equal(first("日本"), "ja")
    // It is part of a name that begins with something else.
    assert.ok(findLanguages("brazil").some(({ id }) => id === "pt-BR"))
    assert.equal(first("farsi"), "fa")
    assert.deepEqual(findLanguages("klingon"), [])
    assert.deepEqual(findLanguages("  "), [])
  })

  it("are known by what people call them", () => {
    const called = (name: string) => languageCalled(name)?.id
    assert.equal(called("Mandarin"), "zh")
    assert.equal(called("chinese"), "zh")
    assert.equal(called("Traditional Chinese"), "zh-Hant")
    assert.equal(called("the Spanish language"), "es")
    assert.equal(called("Français"), "fr")
    assert.equal(called("Arabic"), "ar")
    assert.equal(called("Portuguese"), "pt-BR")
    // Something with a language in its name is another thing, and a code is only a word.
    for (const name of ["Chinese cooking", "Spanish guitar", "it", "no", ""])
      assert.equal(called(name), undefined, name)
    // Someone who learns the other one means that.
    assert.equal(
      languageCalled("Mandarin", [language("zh-Hant")])?.id,
      "zh-Hant"
    )
    for (const one of LANGUAGES) assert.equal(called(one.name), one.id)
  })

  it("say what someone knows who doesn't start at the beginning", () => {
    assert.equal(wordsBefore(language("zh"), "1"), 0)
    assert.equal(wordsBefore(language("zh"), "3"), 295 + 197)
    assert.equal(wordsBefore(language("es"), "some"), 1500)
    // A level that isn't there is the first.
    assert.equal(levelOf(language("es"), "7").id, "new")
    assert.equal(levelsOf(language("yo")).length, 1)
  })

  it("tell the ways of writing apart", () => {
    assert.equal(scriptOf(language("zh")), "Hans")
    assert.equal(scriptOf(language("zh-Hant")), "Hant")
    assert.equal(scriptOf(language("yue")), undefined)
    assert.ok(isLatin(language("vi")))
    assert.ok(!isLatin(language("el")))
  })
})

describe("the word lists", () => {
  it("have as many words as the levels say", () => {
    const said = (id: string, level: string) =>
      Number(
        /([\d,]+) (?:everyday )?words/
          .exec(levelOf(language(id), level).about)![1]
          .replace(",", "")
      )
    assert.equal(said("zh", "1"), hsk1.length)
    assert.equal(said("zh", "7"), hsk7.length)
    assert.equal(said("ja", "1"), jlpt5.length)
  })

  it("have a reading and a meaning for every word", () => {
    for (const word of [...hsk, ...jlpt5].map(readLine)) {
      assert.ok(word.text && word.meanings.length, word.text)
      // Kana read themselves.
      assert.ok(word.reading || !hasHan(word.text), word.text)
      assert.ok(
        word.meanings.every((one) => one.trim() === one),
        word.text
      )
    }
  })

  it("have every tone where it belongs, and no notes for readers of dictionaries", () => {
    const names = UNLISTED.map(([text, sounds]) => ({
      text,
      reading: sounds.join(" "),
      meanings: [],
    }))
    for (const word of [...hsk.map(readLine), ...names]) {
      // Some have a sign between their syllables.
      for (const sound of syllablesOf(word.reading!.replace(/[，,·’'-]/g, " ")))
        assert.equal(withTone(sound, toneOf(sound)), sound, word.text)
      assert.doesNotMatch(
        word.meanings.join(" / "),
        /\bpr\.|\(abbr\. for\)|\( ?\)|^variant of/,
        word.text
      )
    }
    for (const [text, sounds] of UNLISTED)
      assert.equal(sounds.length, [...text].length, text)
  })

  it("start every language they know with something to say", () => {
    for (const [id, lines] of Object.entries(firstWords)) {
      assert.ok(languageOf(id), id)
      assert.ok(lines.length > 10, id)
      assert.ok(
        lines.map(readLine).every(({ text, kinds }) => text && kinds),
        id
      )
    }
  })

  it("are read line by line", () => {
    assert.deepEqual(readLine("书|書|shū|noun|book / letter|本 běn"), {
      text: "书",
      other: "書",
      reading: "shū",
      kinds: ["noun"],
      meanings: ["book", "letter"],
      measures: ["本 běn"],
    })
    assert.deepEqual(readLine("casa||/ˈkasa/|noun|house|feminine"), {
      text: "casa",
      reading: "/ˈkasa/",
      kinds: ["noun"],
      meanings: ["house"],
      gender: "feminine",
    })
  })

  it("turn into the other way of writing", () => {
    const book = readLine("书|書|shū|noun|book|个 gè")
    const written = traditional(book, (one) => (one === "个" ? "個" : one))
    assert.equal(written.text, "書")
    assert.equal(written.other, "书")
    assert.deepEqual(written.measures, ["個 gè"])
    assert.equal(cyrillic("Ljubav"), "љубав")
    assert.equal(cyrillic("džep"), "џеп")
  })
})

describe("looking for a word", () => {
  const list = [
    "吃|吃|chī|verb|to eat|",
    "吃饭|吃飯|chī fàn|verb|to have a meal|",
    "好吃|好吃|hǎo chī|adjective|tasty, good to eat|",
    "池子|池子|chí zi|noun|pond|",
    "窗户|窗戶|chuāng hu|noun|window|",
  ].map(readLine)
  const found = (query: string) =>
    searchWords(list, query).map(({ text }) => text)

  it("goes by how it is written, how it sounds and what it means", () => {
    assert.deepEqual(found("吃"), ["吃", "吃饭", "好吃"])
    assert.equal(found("窗戶")[0], "窗户")
    assert.equal(found("chuanghu")[0], "窗户")
    assert.equal(found("chuang1 hu5")[0], "窗户")
    assert.equal(found("window")[0], "窗户")
    assert.equal(found("eat")[0], "吃")
    assert.deepEqual(found("xyz"), [])
    assert.deepEqual(found(""), [])
  })

  it("isn't put off by signs", () => {
    assert.deepEqual(found("(.*"), [])
  })

  it("takes off what is written onto a word", () => {
    assert.deepEqual(barer("l'addition"), ["addition"])
    assert.deepEqual(barer("dell’acqua"), ["acqua"])
    assert.deepEqual(barer("وماذا"), ["ماذا"])
    assert.deepEqual(barer("والقهوة"), ["القهوة", "قهوة"])
    assert.deepEqual(barer("вода́"), ["вода"])
    assert.deepEqual(barer("Haus"), [])
    // Nothing would be left of them.
    assert.deepEqual(barer("don't"), [])
  })
})

describe("finding one of your own words", () => {
  const finds = (query: string, kind: "text" | "reading", text: string) =>
    new RegExp(patternsFor(query)[kind], "i").test(text)

  it("needs no tones, and no spaces between the syllables", () => {
    assert.ok(finds("ren", "reading", "rén"))
    assert.ok(finds("nihao", "reading", "nǐ hǎo"))
    assert.ok(finds("ni hao", "reading", "nǐ hǎo"))
    assert.ok(finds("nü'ér", "reading", "nǚ ér"))
    assert.ok(finds("nv", "reading", "nǚ"))
    assert.ok(finds("LU", "reading", "lǜ"))
    // Whoever types a tone means that one.
    assert.ok(finds("rén", "reading", "rén"))
    assert.equal(finds("rèn", "reading", "rén"), false)
  })

  it("needs no accents either", () => {
    assert.ok(finds("manana", "text", "mañana"))
    assert.ok(finds("ecole", "text", "École"))
    assert.ok(finds("viet", "text", "Việt"))
    assert.ok(finds("viêt", "text", "Việt"))
    assert.ok(finds("καλημερα", "text", "καλημέρα"))
    assert.ok(finds("еще", "text", "ещё"))
    assert.ok(finds("ice  cream", "text", "ice cream"))
    assert.equal(finds("heart", "text", "the art"), false)
  })

  it("takes signs as they are", () => {
    assert.ok(finds("what?", "text", "what?"))
    assert.equal(finds("a.c", "text", "abc"), false)
    assert.deepEqual(patternsFor("  "), { text: "", reading: "" })
    assert.doesNotThrow(() => finds("(*[\\", "text", "x"))
  })
})

describe("the dictionary", () => {
  const entry = (
    text: string,
    entries: NonNullable<Dictionary["entries"]>
  ): Dictionary => ({
    word: text,
    entries,
    source: { url: `https://en.wiktionary.org/wiki/${text}` },
  })

  it("gives a word its meanings, its sound and its gender", () => {
    const data = entry("casa", [
      {
        partOfSpeech: "noun",
        pronunciations: [{ type: "ipa", text: "/ˈkasa/ [ˈka.sa]" }],
        senses: [
          { definition: "house (building)", tags: ["feminine"] },
          { definition: "(heraldry) a kind of figure", tags: ["heraldry"] },
          { definition: "home" },
        ],
      },
    ])
    assert.deepEqual(readEntry(data, "casa"), {
      kind: "word",
      plain: true,
      word: {
        text: "casa",
        reading: "/ˈkasa/",
        kinds: ["noun"],
        meanings: ["house (building)", "home"],
        gender: "feminine",
        source: "https://en.wiktionary.org/wiki/casa",
      },
    })
  })

  it("sends a form to the word it belongs to", () => {
    const data = entry("quieres", [
      {
        partOfSpeech: "verb",
        senses: [
          {
            definition:
              "second-person singular present indicative of querer; you want",
            tags: ["form of"],
          },
        ],
      },
    ])
    assert.deepEqual(readEntry(data, "quieres"), { kind: "form", of: "querer" })
  })

  it("shows how Russian and Arabic are said", () => {
    const water = entry("вода", [
      {
        partOfSpeech: "noun",
        forms: [
          { word: "вода́", tags: ["canonical", "feminine"] },
          { word: "vodá", tags: ["romanization"] },
        ],
        senses: [{ definition: "water" }],
      },
    ])
    const reading = readEntry(water, "вода")
    assert.ok(reading.kind === "word")
    assert.equal(reading.word.reading, "vodá")
    assert.equal(reading.word.other, "вода́")
    assert.equal(reading.word.gender, "feminine")
  })

  it("leaves out letters, names and slurs", () => {
    const only = (partOfSpeech: string, definition: string, tags?: string[]) =>
      readEntry(
        entry("x", [{ partOfSpeech, senses: [{ definition, tags }] }]),
        "x"
      ).kind
    assert.equal(only("letter", "The 24th letter"), "none")
    assert.equal(only("proper noun", "a surname"), "none")
    assert.equal(only("noun", "a rude word", ["ethnic slur"]), "none")
    assert.equal(only("noun", "a thing"), "word")
    assert.equal(readEntry({}, "x").kind, "none")
  })

  it("keeps a meaning short enough to learn", () => {
    assert.equal(shorten("(transitive) to eat [with accusative]"), "to eat")
    const long = shorten(
      "to do something again and again and again until it is really known by heart, and then once more to be sure of it"
    )
    assert.ok(long.length <= 90)
    assert.match(long, / …$/)
  })

  it("takes off marks that nobody writes", () => {
    assert.equal(unmarked("كِتَاب"), "كتاب")
    assert.equal(unmarked("вода́"), "вода")
    // й and ё have theirs for good.
    assert.equal(unmarked("чёрный"), "чёрный")
    assert.equal(unmarked("café"), "café")
    assert.equal(unmarked("amīcus", "la"), "amicus")
  })

  it("reads the translations on a page of Wiktionary", () => {
    const page = `{{trans-top|opening in a wall}}
* Chinese:
*: Mandarin: {{t+|cmn|窗戶|tr=chuānghu}}, {{t|cmn|窗|tr=chuāng}}, {{t|cmn|牖|tr=yǒu}}
* Spanish: {{t+|es|ventana|f}}
{{trans-bottom}}
{{trans-top|part of a screen}}
* Spanish: {{q|dated}} {{t|es|recuadro|m}}, {{t+|es|[[ventana]]|f}}, {{t|es|ventanilla|f}}
{{trans-bottom}}`
    // Two for each meaning are enough.
    assert.deepEqual(translationsIn(page, "zh"), ["窗戶", "窗"])
    // What is dated comes last.
    assert.deepEqual(translationsIn(page, "es"), ["ventana", "recuadro"])
    assert.deepEqual(translationsIn(page, "de"), [])
  })
})

describe("Japanese in our letters", () => {
  it("writes what kana say", () => {
    const said = {
      たべる: "taberu",
      がっこう: "gakkou",
      しゃしん: "shashin",
      まっちゃ: "matcha",
      きょう: "kyou",
      コーヒー: "koohii",
      パーティー: "paatii",
    }
    for (const [kana, letters] of Object.entries(said))
      assert.equal(romaji(kana), letters)
  })

  it("takes the common ways to type them", () => {
    for (const typed of ["shashin", "syasin", "Shashin"])
      assert.equal(sameSound(typed, "しゃしん"), true, typed)
    assert.equal(sameSound("tōkyō", "とうきょう"), true)
    assert.equal(sameSound("tokyo", "とうきょう"), "short")
    assert.equal(sameSound("konnichiwa", "こんにちは"), true)
    assert.equal(sameSound("neko", "いぬ"), false)
    assert.equal(sameSound("", "いぬ"), false)
  })

  it("puts kana above the signs they belong to", () => {
    assert.deepEqual(rubyOf({ text: "食べる", reading: "たべる" }, "ja"), [
      ["食", "た"],
      ["べる"],
    ])
    assert.deepEqual(rubyOf({ text: "お金", reading: "おかね" }, "ja"), [
      ["お"],
      ["金", "かね"],
    ])
    assert.equal(rubyOf({ text: "これ", reading: "これ" }, "ja"), null)
    assert.equal(rubyOf({ text: "Haus", reading: "/haʊ̯s/" }, "de"), null)
  })
})

describe("recordings", () => {
  const german = { dictionary: "de", sentences: "deu" }

  it("are told by the name of the file", () => {
    const says = (file: string, word = "Haus", codes = german) =>
      saysWord(file, word, codes)
    assert.ok(says("File:De-Haus.ogg"))
    assert.ok(says("File:De-at-Haus.ogg"))
    assert.ok(says("File:De-Haus2.ogg"))
    assert.ok(says("File:De-Haus-2.ogg"))
    assert.ok(says("File:De-wie geht’s.ogg", "wie geht's"))
    assert.ok(says("File:LL-Q188 (deu)-Sebastian Wallroth-Haus.wav"))
    assert.ok(!says("File:De-Hausboot.ogg"))
    assert.ok(!says("File:En-us-house.ogg", "house"))
    assert.ok(!says("File:LL-Q7411 (nld)-Someone-Haus.wav"))
    assert.ok(!says("File:Haus.jpg"))
  })

  it("are only used when their licence lets anyone play them", () => {
    const page = (title: string, license: string) => ({
      title,
      videoinfo: [
        {
          mime: "application/ogg",
          extmetadata: {
            LicenseShortName: { value: license },
            Artist: { value: "Speaker: Ada Recorder: Ben" },
          },
          derivatives: [
            {
              type: "audio/mpeg",
              src: `https://upload.wikimedia.org/${title}.mp3`,
            },
          ],
        },
      ],
    })
    const found = readRecordings({
      query: {
        pages: [
          page("File:De-Haus.ogg", "CC BY-SA 4.0"),
          page("File:De-Baum.ogg", "CC BY-NC 2.0"),
        ],
      },
    })
    const house = recordingNamed(found, "File:De-Haus.ogg")
    assert.equal(house?.license, "CC BY-SA 4.0")
    assert.equal(house?.by, "Ada")
    assert.equal(recordingNamed(found, "File:De-Baum.ogg"), null)
  })
})

describe("voices", () => {
  const voice = (name: string, lang: string): Voice => ({
    name,
    lang,
    voiceURI: name,
    default: false,
  })

  it("speak the language, and not its neighbour", () => {
    assert.ok(fits({ lang: "zh_CN" }, "zh-CN"))
    assert.ok(fits({ lang: "zh-TW" }, "zh-CN"))
    assert.ok(fits({ lang: "cmn-CN" }, "zh-CN"))
    // Cantonese is another language, though the characters are the same.
    assert.ok(!fits({ lang: "zh-HK" }, "zh-CN"))
    assert.ok(!fits({ lang: "zh-CN" }, "zh-HK"))
    assert.ok(fits({ lang: "nb-NO" }, "nn-NO"))
    assert.ok(!fits({ lang: "en-US" }, "es-ES"))
  })

  it("come with the most natural one first, and the odd ones last", () => {
    const found = voicesOf(
      [
        voice("Eddy (Chinese (China mainland))", "zh-CN"),
        voice("Microsoft Huihui - Chinese (Simplified, PRC)", "zh-CN"),
        voice("Microsoft XiaoxiaoLiaoning Online (Natural)", "zh-CN-liaoning"),
        voice(
          "Microsoft Xiaoxiao Online (Natural) - Chinese (Mainland)",
          "zh-CN"
        ),
        voice("Google 粤語（香港）", "zh-HK"),
        voice("Samantha", "en-US"),
      ],
      "zh-CN"
    ).map(({ name }) => shortName(name))
    assert.equal(found[0], "Xiaoxiao (Natural)")
    assert.equal(found.at(-1), "Eddy (Chinese (China mainland))")
    assert.equal(found.length, 4)
  })

  it("get a word written so that they read it right", () => {
    const say = (id: string, text: string, reading = "", other?: string) =>
      sayable({ text, reading, other }, language(id))
    assert.equal(say("ar", "كتاب", "kitāb", "كِتَاب"), "كِتَاب")
    assert.equal(say("ja", "日", "ひ"), "ひ")
    assert.equal(say("ja", "日本", "にほん"), "日本")
    // The stress is for learners, and a voice would stumble over it.
    assert.equal(say("ru", "вода", "vodá", "вода́"), "вода")
  })

  it("know which languages Google speaks", () => {
    assert.equal(googleVoice("zh-CN"), "cmn-CN-Chirp3-HD-Aoede")
    assert.equal(googleVoice("yi"), null)
  })
})
