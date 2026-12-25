import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { defaultSettings } from "@/features/pika/settings"
import { QuestsProblem } from "./client/api"
import { createBoard, type BoardEnv } from "./client/board"
import { createTalk, type TalkEnv } from "./client/talk"
import { emptyDraft } from "./lib/draft"
import { newQuest, tick } from "./lib/quest"
import type { Reward } from "./lib/reward"
import type { Board, Quest, QuestDraft } from "./types"

const TODAY = "2026-12-24"

let ids = 0
const make = (draft: Partial<QuestDraft>): Quest =>
  newQuest(
    { ...emptyDraft(draft.kind), title: "Quest", ...draft },
    { id: `q${++ids}`, today: TODAY, now: "", newId: () => `s${++ids}` }
  )
const step = (title: string) => ({
  title,
  due: TODAY,
  time: null,
  minutes: null,
})
const boardOf = (...quests: Quest[]): Board => ({
  quests,
  days: [],
  totals: { xp: 0, deeds: 0, quests: 0, areas: {} },
  recent: [],
  about: "",
})

/** Answers that come when the test says so. */
function later<T>() {
  let answer!: (value: T) => void
  let refuse!: (error: Error) => void
  const promise = new Promise<T>((resolve, reject) => {
    answer = resolve
    refuse = reject
  })
  return { promise, answer, refuse }
}
const settled = () => new Promise((resolve) => setTimeout(resolve, 0))

function page(board: Board, api: Partial<BoardEnv["api"]> = {}) {
  const calls: string[] = []
  const rewards: Reward[] = []
  const troubles: string[] = []
  let lost = 0
  let clock = 0
  let next: (() => void) | null = null
  const nothing = () => Promise.reject(new Error("not expected"))
  const env: BoardEnv = {
    api: {
      openBoard: async () => {
        calls.push("open")
        return board
      },
      createQuests: nothing,
      updateQuest: nothing,
      tickItem: nothing,
      moveSteps: nothing,
      pauseQuest: nothing,
      removeQuest: nothing,
      saveAbout: nothing,
      setCalendar: nothing,
      takeOffer: nothing,
      ...api,
    },
    today: () => TODAY,
    now: () => clock,
    onReward: (reward) => void rewards.push(reward),
    onTrouble: (message) => void troubles.push(message),
    onLost: () => void lost++,
    later: (work) => void (next = work),
  }
  const store = createBoard(env)
  return {
    store,
    calls,
    rewards,
    troubles,
    lost: () => lost,
    wait: (ms: number) => (clock += ms),
    /** What was put off is due. False when nothing was. */
    due: () => {
      const work = next
      next = null
      work?.()
      return work !== null
    },
    steps: (id: string) =>
      store
        .state()
        .board!.quests.find((quest) => quest.id === id)!
        .steps.map(({ done }) => done !== null),
  }
}

describe("the quests on the page", () => {
  it("show a tick at once, and save one after the other", async () => {
    const quest = make({ steps: [step("One"), step("Two")] })
    const [one, two] = quest.steps
    const saves: string[] = []
    const first = later<void>()
    let inDatabase = quest
    const { store, steps, rewards } = page(boardOf(quest), {
      tickItem: async (_, item, done) => {
        saves.push(item)
        if (item === one.id) await first.promise
        const outcome = tick(inDatabase, item, done, TODAY)!
        inDatabase = outcome.quest
        return outcome
      },
    })
    await store.load()
    const both = [
      store.tick(quest.id, one.id, true),
      store.tick(quest.id, two.id, true),
    ]
    assert.deepEqual(steps(quest.id), [true, true])
    assert.equal(store.state().board!.totals.xp, 60)
    await settled()
    // The second waits for the first.
    assert.deepEqual(saves, [one.id])
    first.answer()
    assert.deepEqual(await Promise.all(both), [true, true])
    assert.deepEqual(saves, [one.id, two.id])
    assert.deepEqual(steps(quest.id), [true, true])
    const { totals, recent } = store.state().board!
    assert.deepEqual(totals, {
      xp: 60,
      deeds: 2,
      quests: 1,
      areas: { other: 2 },
    })
    assert.equal(recent.length, 3)

    assert.equal(rewards.length, 2)
    assert.deepEqual([rewards[0].xp, rewards[0].finished], [20, null])
    assert.deepEqual(
      rewards[0].badges.map(({ id }) => id),
      ["first"]
    )
    assert.deepEqual([rewards[1].xp, rewards[1].finished?.id], [40, quest.id])
    assert.deepEqual(
      rewards[1].badges.map(({ id }) => id),
      ["quest1"]
    )
  })

  it("take back what couldn't be saved, and keep the rest", async () => {
    const quest = make({ steps: [step("One"), step("Two"), step("Three")] })
    const [one, two] = quest.steps
    const { store, steps, troubles, calls } = page(boardOf(quest), {
      tickItem: async (_, item, done) => {
        if (item === one.id)
          throw new QuestsProblem("Your database didn't answer.", 502)
        return tick(quest, item, done, TODAY)!
      },
    })
    await store.load()
    const both = [
      store.tick(quest.id, one.id, true),
      store.tick(quest.id, two.id, true),
    ]
    assert.deepEqual(steps(quest.id), [true, true, false])
    assert.deepEqual(await Promise.all(both), [false, true])
    assert.deepEqual(steps(quest.id), [false, true, false])
    assert.equal(store.state().board!.totals.xp, 20)
    assert.deepEqual(troubles, ["Your database didn't answer."])
    assert.deepEqual(calls, ["open"])
  })

  it("are read again when one was deleted somewhere else", async () => {
    const quest = make({ title: "Call mom" })
    let there = boardOf(quest)
    const { store, troubles } = page(there, {
      openBoard: async () => there,
      tickItem: async () => {
        there = boardOf()
        throw new QuestsProblem("That quest was not found.", 404)
      },
    })
    await store.load()
    await store.tick(quest.id, quest.steps[0].id, true)
    await store.load()
    assert.deepEqual(store.state().board!.quests, [])
    assert.equal(troubles.length, 1)
  })

  it("do nothing for a tick that changes nothing", async () => {
    const quest = make({})
    const { store } = page(boardOf(quest))
    await store.load()
    assert.equal(await store.tick(quest.id, "nothing", true), false)
    assert.equal(await store.tick(quest.id, quest.steps[0].id, false), false)
    assert.equal(await store.tick("nobody", "x", true), false)
  })

  it("move, pause and go away at once", async () => {
    const quest = make({ steps: [step("One")] })
    const other = make({ title: "Other" })
    const { store } = page(boardOf(quest, other), {
      moveSteps: async () => ({ quests: [] }),
      pauseQuest: async () => ({
        quest: { ...other, status: "paused" },
        earned: [],
        taken: [],
      }),
      removeQuest: async () => ({}),
    })
    await store.load()
    const seen = () => store.state().board!.quests
    const moving = store.move([
      {
        quest: quest.id,
        step: quest.steps[0].id,
        due: "2026-12-30",
        time: null,
      },
    ])
    assert.equal(seen()[0].steps[0].due, "2026-12-30")
    await moving
    const pausing = store.pause(other.id, true)
    assert.equal(seen()[1].status, "paused")
    await pausing
    const removing = store.remove(quest.id)
    assert.deepEqual(
      seen().map(({ id }) => id),
      [other.id]
    )
    await removing
    assert.deepEqual(
      seen().map(({ id }) => id),
      [other.id]
    )
  })

  it("say when the database is gone, and are read again after a while", async () => {
    let fails = false
    const { store, lost, wait, calls } = page(boardOf(), {
      openBoard: async () => {
        calls.push("open")
        if (fails) throw new QuestsProblem("Connect a database first.", 424)
        return boardOf()
      },
    })
    await store.load()
    store.freshen()
    await settled()
    assert.equal(calls.length, 1)
    wait(6 * 60_000)
    fails = true
    store.freshen()
    await settled()
    assert.equal(calls.length, 2)
    assert.equal(lost(), 1)
    assert.equal(store.state().trouble, "Connect a database first.")
    // What was read before stays on the page.
    assert.ok(store.state().board)
  })

  it("are read once more when Google Calendar has to follow a change", async () => {
    const calendar = {
      calendarId: "primary",
      zone: "Asia/Kolkata",
      key: "k",
      events: {},
      problem: null,
    }
    const mine = { ...make({ steps: [step("One")] }), calendar }
    const other = make({ steps: [step("Two")] })
    let database = boardOf(mine, other)
    const { store, due } = page(database, {
      openBoard: async () => database,
      pauseQuest: async (id, paused) => ({
        quest: {
          ...database.quests.find((quest) => quest.id === id)!,
          status: paused ? "paused" : "active",
        },
        earned: [],
        taken: [],
      }),
    })
    await store.load()
    await store.pause(other.id, true)
    assert.equal(due(), false)

    await store.pause(mine.id, true)
    database = boardOf(
      { ...mine, calendar: { ...calendar, problem: "Google said no." } },
      other
    )
    assert.equal(due(), true)
    await settled()
    const [first] = store.state().board!.quests
    assert.equal(first.calendar?.problem, "Google said no.")
  })
})

function talking(say: TalkEnv["say"], more: Partial<TalkEnv> = {}) {
  const spoken: string[] = []
  const talk = createTalk({
    settings: { ...defaultSettings(), replies: "voice" },
    links: () => [{}] as unknown as ReturnType<TalkEnv["links"]>,
    say,
    speak: (text) => {
      spoken.push(text)
      return { done: Promise.resolve(), stop: () => {} }
    },
    listen: () =>
      ({
        words: Promise.resolve(""),
        finish: () => {},
        cancel: () => {},
      }) as unknown as ReturnType<TalkEnv["listen"]>,
    onFail: () => {},
    hush: () => {},
    unlock: () => {},
    alone: () => {},
    ...more,
  })
  return {
    talk,
    spoken,
    texts: () => talk.state().lines.map(({ text }) => text),
  }
}
const answered = (text: string, answer: string) => ({
  said: { id: 1, who: "you" as const, text },
  answer: { id: 2, who: "pika" as const, text: answer },
  note: "",
})

describe("the talk", () => {
  it("shows what was said while Pika thinks, and then both as they were kept", async () => {
    const reply = later<ReturnType<typeof answered>>()
    const { talk, texts, spoken } = talking(() => reply.promise)
    const saying = talk.say("  Hi  ")
    assert.deepEqual(texts(), ["Hi", ""])
    assert.equal(talk.state().phase, "thinking")
    reply.answer(answered("Hi", "Hello!"))
    await saying
    assert.deepEqual(
      talk.state().lines.map(({ id }) => id),
      [1, 2]
    )
    assert.equal(talk.state().phase, "idle")
    // It was typed, so it isn't read out.
    assert.deepEqual(spoken, [])
  })

  it("can be said again when there was no answer", async () => {
    let fails = true
    const { talk, texts } = talking(async (text) => {
      if (fails) throw new Error("The AI you use has run out for now.")
      return answered(text, "Hello!")
    })
    await talk.say("Hi")
    assert.deepEqual(texts(), ["Hi", "The AI you use has run out for now."])
    assert.equal(talk.state().failed, "Hi")
    fails = false
    talk.again()
    await settled()
    assert.deepEqual(texts(), ["Hi", "Hello!"])
    assert.equal(talk.state().failed, null)
  })

  it("answers aloud when it was spoken to, but not to someone in danger", async () => {
    const heard = (words: string) => () =>
      ({
        words: Promise.resolve(words),
        finish: () => {},
        cancel: () => {},
      }) as unknown as ReturnType<TalkEnv["listen"]>
    const { talk, spoken } = talking(async (text) => answered(text, "Hello!"), {
      listen: heard("Hi"),
    })
    talk.toggleMic()
    await settled()
    assert.deepEqual(spoken, ["Hello!"])

    const careful = talking(
      async (text) => {
        const both = answered(text, "I'm glad you told me.")
        return { ...both, answer: { ...both.answer, care: true } }
      },
      { listen: heard("Hi") }
    )
    careful.talk.toggleMic()
    await settled()
    assert.deepEqual(careful.spoken, [])
  })

  it("drops an answer nobody waits for any more", async () => {
    const reply = later<ReturnType<typeof answered>>()
    const { talk, texts } = talking(() => reply.promise)
    const saying = talk.say("Hi")
    talk.stop()
    reply.answer(answered("Hi", "Hello!"))
    await saying
    assert.deepEqual(texts(), ["Hi"])
    assert.equal(talk.state().phase, "idle")
  })

  it("puts what was said before above it, and marks what was taken", () => {
    const { talk } = talking(async (text) => answered(text, "Hello!"))
    const offer = {
      quests: [emptyDraft()],
      changes: [],
      remember: "",
      taken: [],
    }
    talk.load([{ id: 5, who: "pika", text: "Before", offer }])
    talk.took(5, ["0"])
    talk.took(5, ["0"])
    assert.deepEqual(talk.state().lines[0].offer?.taken, ["0"])
    talk.clear()
    assert.deepEqual(talk.state().lines, [])
  })
})
