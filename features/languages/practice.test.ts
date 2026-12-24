import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { checkSpoken, checkTyped, heardOf } from "./lib/answers"
import {
  answered,
  dueBy,
  freshLeft,
  KNOWN_STAGE,
  soonAgain,
  standingOf,
} from "./lib/cards"
import {
  inOrder,
  LEAST,
  makeRound,
  spoken,
  tilesOf,
  wrongFor,
  type Focus,
  type Setting,
} from "./lib/exercises"
import { startSession, step, type Session } from "./lib/session"
import type { Answer, Card, StudyCard, Word } from "./types"

const TODAY = "2026-12-24"

const word = (
  text: string,
  meaning = text,
  more: Partial<Word> = {}
): Word => ({
  text,
  reading: "",
  kinds: ["noun"],
  meanings: [meaning],
  ...more,
})
const card = (
  text: string,
  review: Card["review"] = null,
  more: Partial<StudyCard> = {}
): StudyCard => ({
  word: word(text),
  review,
  learnedOn: review ? "2026-12-01" : null,
  lapses: 0,
  own: false,
  ...more,
})
const due = (stage: number, on = TODAY) => ({
  stage,
  due: on,
  last: "2026-12-20",
})

describe("when a word comes back", () => {
  it("takes longer each time it is known", () => {
    let now: Card = card("casa")
    const days: string[] = []
    let today = TODAY
    for (let time = 0; time < 5; time++) {
      now = answered(now, "knew", today)
      today = now.review!.due
      days.push(today)
    }
    // After 1, 3, 7, 16 and 35 days.
    assert.deepEqual(days, [
      "2026-12-25",
      "2026-12-28",
      "2027-01-04",
      "2027-01-20",
      "2027-02-24",
    ])
    assert.equal(now.learnedOn, TODAY)
    assert.equal(standingOf(now), "known")
  })

  it("starts over when it was forgotten", () => {
    const after = answered(card("casa", due(3)), "missed", TODAY)
    assert.equal(after.review!.due, "2026-12-25")
    assert.equal(after.lapses, 1)
    assert.equal(standingOf(after), "learning")
  })

  it("counts an answer that arrives twice only once", () => {
    const once = answered(card("casa", due(1)), "knew", TODAY)
    assert.equal(answered(once, "knew", TODAY), once)
    const missed = answered(card("casa", due(1)), "missed", TODAY)
    assert.equal(answered(missed, "missed", TODAY), missed)
    // A new word that wasn't known has nothing to lose.
    const fresh = card("casa")
    assert.equal(answered(fresh, "missed", TODAY), fresh)
  })

  it("asks about a word that was known before only once more", () => {
    const after = answered(card("hola"), "already", TODAY)
    assert.equal(after.review!.stage, KNOWN_STAGE)
    assert.equal(after.learnedOn, null)
    assert.equal(standingOf(after), "known")
  })

  it("brings one that went wrong in practice back tomorrow", () => {
    const later = card("casa", due(3, "2027-01-10"))
    const after = soonAgain(later, TODAY)
    assert.deepEqual(after.review, { ...later.review, due: "2026-12-25" })
    const today = card("casa", due(3))
    assert.equal(soonAgain(today, TODAY), today)
  })

  it("adds up what there is to do", () => {
    const on = { "2026-12-20": 2, "2026-12-24": 3, "2026-12-25": 9 }
    assert.equal(dueBy(on, TODAY), 5)
    assert.equal(freshLeft({ perDay: 10, fresh: { [TODAY]: 4 } }, TODAY), 6)
    assert.equal(freshLeft({ perDay: 5, fresh: { [TODAY]: 9 } }, TODAY), 0)
    assert.equal(freshLeft({ perDay: 5, fresh: {} }, TODAY), 5)
  })
})

describe("a study session", () => {
  /** Goes through it, and tells what was shown and what was kept. */
  function run(
    cards: { due?: Card[]; fresh?: Card[] },
    answers: (text: string, kind: string, times: number) => Answer
  ) {
    const all = new Map(
      [...(cards.due ?? []), ...(cards.fresh ?? [])].map((one) => [
        one.word.text,
        one,
      ])
    )
    let session: Session = startSession(cards.due ?? [], cards.fresh ?? [])
    const shown: string[] = []
    const kept: string[] = []
    const times = new Map<string, number>()
    while (session.steps.length && shown.length < 50) {
      const [{ text, kind }] = session.steps
      const name = `${kind} ${text}`
      times.set(name, (times.get(name) ?? 0) + 1)
      shown.push(name)
      const next = step(
        session,
        answers(text, kind, times.get(name)!),
        (one) => !all.get(one)!.review
      )
      session = next.session
      if (next.keep) {
        kept.push(`${text} ${next.keep}`)
        all.set(text, answered(all.get(text)!, next.keep, TODAY))
      }
    }
    return { shown, kept, session }
  }

  it("shows a new word, then asks it both ways round", () => {
    const { shown, kept, session } = run(
      { fresh: [card("uno"), card("dos"), card("tres")] },
      () => "knew"
    )
    assert.deepEqual(shown, [
      "meet uno",
      "meet dos",
      "meet tres",
      "meaning uno",
      "meaning dos",
      "meaning tres",
      "word uno",
      "word dos",
      "word tres",
    ])
    assert.deepEqual(kept, ["uno knew", "dos knew", "tres knew"])
    assert.equal(session.done, 3)
  })

  it("asks again for what was forgotten, and keeps only the first answer", () => {
    const { shown, kept, session } = run(
      {
        due: [card("a", due(0)), card("b", due(2)), card("c", due(4))],
      },
      (text, _kind, times) => (text === "a" && times === 1 ? "missed" : "knew")
    )
    // One that is known better has to be come up with.
    assert.deepEqual(shown, ["meaning a", "word b", "word c", "meaning a"])
    assert.deepEqual(kept, ["a missed", "b knew", "c knew"])
    assert.deepEqual(session.missed, ["a"])
    assert.equal(session.done, session.total)
  })

  it("has a new word after every few that are due", () => {
    const { steps } = startSession(
      ["a", "b", "c", "d"].map((text) => card(text, due(0))),
      [card("new"), card("newer")]
    )
    assert.deepEqual(
      steps.map(({ text }) => text),
      ["a", "b", "c", "new", "d", "newer"]
    )
  })

  it("lets go of a word that was known already", () => {
    const { shown, kept } = run({ fresh: [card("hola")] }, () => "already")
    assert.deepEqual(shown, ["meet hola"])
    assert.deepEqual(kept, ["hola already"])
  })
})

describe("judging an answer", () => {
  it("doesn't mind capitals, signs or missing accents", () => {
    const coffee = word("café")
    assert.deepEqual(checkTyped("Café!", coffee, false), { right: true })
    assert.deepEqual(checkTyped("cafe", coffee, false), {
      right: true,
      note: "Mind the accents: it is café.",
    })
    assert.equal(checkTyped("café con leche", coffee, false).right, false)
    assert.equal(checkTyped("  ", coffee, false).right, false)
  })

  it("says when it was close", () => {
    const window = word("ventana", "window")
    const { right, note } = checkTyped("ventena", window, false)
    assert.equal(right, false)
    assert.match(note!, /one letter/)
    assert.equal(checkTyped("puerta", window, false).note, undefined)
  })

  it("takes the sound of a word in letters we can type", () => {
    const water = word("вода", "water", { reading: "vodá", other: "вода́" })
    assert.deepEqual(checkTyped("voda", water, false), {
      right: true,
      note: "It is written вода.",
    })
    const eat = word("食べる", "to eat", { reading: "たべる" })
    assert.equal(checkTyped("taberu", eat, false).right, true)
    assert.equal(checkTyped("たべる", eat, false).right, true)
    assert.equal(checkTyped("nomu", eat, false).right, false)
    // Arabic is written without its vowels, or with them.
    const book = word("كتاب", "book", { reading: "kitāb" })
    assert.equal(checkTyped("كِتَاب", book, false).right, true)
    assert.equal(checkTyped("kitab", book, false).right, true)
  })

  it("takes any one of the meanings, in English", () => {
    const house = word("casa", "house; home", {
      meanings: ["house; home", "to be at home (in a game)"],
    })
    for (const typed of ["casa", "house", "Home", "a house", "home, house"])
      assert.equal(checkTyped(typed, house, false).right, true, typed)
    for (const typed of ["mouse", "horse", "game", "to", "and"])
      assert.equal(checkTyped(typed, house, false).right, false, typed)
  })

  it("isn't about how they write English", () => {
    const right = (typed: string, ...meanings: string[]) =>
      checkTyped(typed, word("x", "", { meanings }), false).right
    for (const [typed, meaning] of [
      ["is", "to be (am, is, are)"],
      ["look", "to look at; to watch"],
      ["listen to", "to listen; to hear"],
      ["eyes", "eye"],
      ["6", "six"],
      ["color", "colour"],
      ["theater", "theatre"],
      ["mom", "mum; mother"],
      ["bye", "goodbye"],
      ["good bye", "goodbye"],
      ["tomorow", "tomorrow"],
      ["o clock", "o'clock"],
    ])
      assert.ok(right(typed, meaning), `${typed} for ${meaning}`)
    // One letter makes another word of a short one.
    for (const [typed, meaning] of [
      ["there", "where"],
      ["these", "those"],
      ["over there", "over here"],
      ["month", "mouth"],
      ["news", "new"],
    ])
      assert.ok(!right(typed, meaning), `${typed} for ${meaning}`)
  })

  it("understands a sentence with a word missing, and not a wrong word", () => {
    const { right, parts } = checkSpoken(
      "Quiero un café con leche",
      "quiero café con leche"
    )
    assert.equal(right, true)
    assert.deepEqual(
      parts.filter(({ heard }) => !heard).map(({ text }) => text),
      ["un"]
    )
    assert.equal(checkSpoken("casa", "cosa").right, false)
    assert.equal(checkSpoken("Casa", "casa.").right, true)
    // Thai has no spaces, and the listening may come back with some.
    assert.equal(checkSpoken("ขอบคุณ", "ขอบ คุณ").right, true)
    assert.deepEqual(heardOf(["a", "b", "a"], ["b", "a"]), [false, true, true])
  })
})

/** The same dice each time. */
const dice = (seed = 7) => {
  let state = seed
  return () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
}

describe("a round of practice", () => {
  const sentence = (id: number, text: string, translation = "…") => ({
    id,
    text,
    translation,
    by: "Ada",
  })
  const cards = [
    card("casa", due(3), {
      sentences: [sentence(1, "La casa es grande.")],
    }),
    card("perro", due(1), {
      sentences: [sentence(2, "Tengo un perro negro.")],
    }),
    card("gato", due(0), { sentences: [sentence(3, "El gato duerme.")] }),
    card("mesa", due(1), { sentences: [sentence(4, "La mesa está rota.")] }),
    card("libro", due(2), { sentences: [sentence(5, "Leo un libro.")] }),
  ]
  const others = [...cards.map((one) => one.word), word("silla"), word("sol")]
  const usual = (): Setting => ({
    others,
    twins: [],
    sounds: {},
    speech: "es-ES",
    mandarin: false,
    speaks: true,
    hears: true,
    focus: "mix",
    random: dice(),
  })
  const round = (focus: Focus = "mix", setting: Partial<Setting> = {}) =>
    makeRound(cards, { ...usual(), focus, ...setting })

  it("asks about every word, and never twice in a row", () => {
    for (let seed = 1; seed < 60; seed++) {
      const questions = round("mix", { random: dice(seed) })
      assert.equal(questions.length, 10)
      const texts = questions.map((one) => one.card.word.text)
      assert.equal(new Set(texts).size, cards.length)
      texts.forEach((text, at) => assert.notEqual(text, texts[at - 1]))
      const names = questions.map((one) => `${one.kind} ${one.card.word.text}`)
      assert.equal(new Set(names).size, names.length)
      // Tones are only for Mandarin.
      assert.ok(questions.every(({ kind }) => kind !== "tones"))
    }
  })

  it("asks about other words in the next round", () => {
    const many = Array.from({ length: 30 }, (_, at) => card(`palabra${at}`))
    const random = dice()
    const asked = new Set<string>()
    for (let round = 0; round < 25; round++)
      for (const question of makeRound(many, { ...usual(), random }))
        asked.add(question.card.word.text)
    assert.equal(asked.size, many.length)
  })

  it("has one right answer among those to choose from", () => {
    for (let seed = 1; seed < 60; seed++)
      for (const question of round("mix", { random: dice(seed) })) {
        if (!("options" in question)) continue
        const { options, right, card: asked } = question
        const chosen = options[right]
        assert.equal(
          typeof chosen === "string" ? chosen : chosen.text,
          question.kind === "word" || question.kind === "gap"
            ? asked.word.text
            : asked.word.meanings[0]
        )
        assert.equal(new Set<unknown>(options).size, options.length)
      }
  })

  it("does without sound and without a microphone", () => {
    const quiet = round("mix", { speaks: false, hears: false })
    assert.ok(quiet.length >= 5)
    assert.ok(quiet.every(({ kind }) => !/hear|type|say/.test(kind)))
    assert.deepEqual(round("speaking", { hears: false }), [])
    assert.ok(round("listening").every(({ kind }) => /hear|type/.test(kind)))
  })

  it("needs a few words to begin with", () => {
    const few = cards.slice(0, LEAST - 1)
    assert.deepEqual(makeRound(few, usual()), [])
  })

  it("doesn't offer another right answer as a wrong one", () => {
    const eat = word("comer", "to eat", { kinds: ["verb"] })
    const pool = [
      word("tomar", "to drink; to eat", { kinds: ["verb"] }),
      word("ir", "to go", { kinds: ["verb"] }),
      word("andar", "to go", { kinds: ["verb"] }),
      word("ver", "to see", { kinds: ["verb"] }),
      word("sol", "sun"),
    ]
    for (let seed = 1; seed < 30; seed++) {
      const wrong = wrongFor(eat, pool, dice(seed)).map(({ text }) => text)
      assert.ok(!wrong.includes("tomar"))
      // Nor two that mean the same.
      assert.ok(!(wrong.includes("ir") && wrong.includes("andar")))
      assert.equal(wrong.length, 3)
    }
  })

  it("doesn't ask which of two words that sound the same it was", () => {
    const heard = (text: string, reading: string, meaning: string) =>
      word(text, meaning, { reading, kinds: ["pronoun"] })
    const he = heard("他", "tā", "he")
    const twins = [he, heard("她", "tā", "she"), heard("它", "tā", "it")]
    const cards = [
      he,
      heard("我", "wǒ", "I"),
      heard("你", "nǐ", "you"),
      heard("谁", "shéi", "who"),
    ].map((one) => card(one.text, null, { word: one }))
    const setting = {
      ...usual(),
      others: [...cards.map((one) => one.word), ...twins],
      twins,
      focus: "listening" as const,
    }
    let typed = 0
    for (let seed = 1; seed < 80; seed++)
      for (const question of makeRound(cards, {
        ...setting,
        random: dice(seed),
      })) {
        if (question.card.word !== he) continue
        if (question.kind === "hear")
          assert.ok(!question.options.some((one) => /she|it/.test(one)))
        if (question.kind !== "type") continue
        typed++
        const words = question.twins.map(({ text }) => text)
        assert.deepEqual(words, ["她", "它"])
      }
    assert.ok(typed > 0)
  })

  it("doesn't give a word away by showing how it is read", () => {
    const read = (text: string, reading: string, kind = "noun") =>
      word(text, text, { reading, kinds: [kind] })
    const pool = [
      ...["بيت", "كتاب", "ماء"].map((text) => read(text, "")),
      read("نعم", "na'am", "interjection"),
      read("لا", "lā", "interjection"),
      read("شمس", "shams"),
    ]
    for (let seed = 1; seed < 20; seed++) {
      const wrong = wrongFor(read("قمر", "qamar"), pool, dice(seed), true)
      assert.deepEqual(wrong.map(({ text }) => text).sort(), [
        "شمس",
        "لا",
        "نعم",
      ])
    }
    // A list has the same word without its reading. The one that was learned is taken.
    const texts = ["a", "b", "c", "d"]
    const questions = makeRound(
      texts.map((text) => card(text, null, { word: read(text, `-${text}-`) })),
      { ...usual(), others: texts.map((text) => read(text, "")) }
    ).filter((question) => question.kind === "word")
    assert.ok(questions.length > 0)
    for (const { options } of questions)
      assert.ok(options.every(({ reading }) => reading))
  })

  it("mixes the words of a sentence, two of which may be the same", () => {
    const [question] = round("sentences").filter(({ kind }) => kind === "build")
    assert.ok(question.kind === "build")
    const { tiles, order } = question
    assert.notDeepEqual(
      order,
      tiles.map((_, at) => at)
    )
    assert.ok(
      inOrder(
        tiles,
        tiles.map((_, at) => at)
      )
    )
    assert.ok(!inOrder(tiles, order))

    const twice = tilesOf(sentence(9, "la mesa y la silla"), "es-ES")
    assert.ok(inOrder(twice, [3, 1, 2, 0, 4]))
    assert.ok(!inOrder(twice, [0, 1, 2]))
  })

  it("lets each word be heard, and all of them in a row", () => {
    const build = (setting: Partial<Setting>) => {
      const [question] = round("sentences", setting).filter(
        ({ kind, card: { word } }) => kind === "build" && word.text === "libro"
      )
      assert.ok(question.kind === "build")
      return question.tiles
    }
    const [leo, un, libro] = build({})
    assert.deepEqual(spoken([un, libro]), { text: "un libro", recording: null })
    const sounds = {
      Leo: ["leo.mp3"],
      un: ["un.mp3"],
      libro: ["li.mp3", "bro.mp3"],
    }
    assert.equal(leo.urls, undefined)
    assert.deepEqual(spoken(build({ sounds })), {
      text: "Leo un libro",
      recording: { urls: ["leo.mp3", "un.mp3", "li.mp3", "bro.mp3"] },
    })
    // Chinese has no spaces.
    const tile = (text: string) => ({ text, pieces: [] })
    assert.equal(spoken([tile("你"), tile("什么")]).text, "你什么")
  })

  it("keeps the pinyin on the words of a sentence", () => {
    const tiles = tilesOf(
      {
        ...sentence(1, "我学习。"),
        pieces: [["我", "wǒ"], ["学", "xué"], ["习", "xí"], ["。"]],
        words: ["我", "学习", "。"],
      },
      "zh-CN"
    )
    assert.deepEqual(tiles, [
      { text: "我", pieces: [["我", "wǒ"]] },
      {
        text: "学习",
        pieces: [
          ["学", "xué"],
          ["习", "xí"],
        ],
      },
    ])
  })
})
