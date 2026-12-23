import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, it, test } from "node:test"
import { careToFill, careToPress, forAi, type Care } from "./lib/caution"
import type { Scene } from "./lib/meaning"
import {
  changeText,
  findControl,
  labelsOf,
  lookText,
  screenText,
  type Change,
  type Control,
  type Kind,
  type Screen,
} from "./lib/screen"
import { SETTINGS } from "./lib/topics/screen"
import { understand } from "./lib/understand"

/** Using any page: finding what is meant, what is asked first, and what an AI gets to know. */

const control = (
  kind: Kind,
  name: string,
  more: Partial<Control> = {}
): Control => ({ kind, name, within: "", ...more })

const screen = (controls: Control[], more: Partial<Screen> = {}): Screen => ({
  title: "What's new",
  over: null,
  problems: [],
  controls,
  ...more,
})

/** The admin's page for messages to everyone, as it is read from the app. */
const NEWS = screen([
  control("link", "Credentials", { frame: true }),
  control("link", "Accounts"),
  control("link", "Waiting list 3 waiting"),
  control("link", "What's new", { on: true }),
  control("link", "Feedback"),
  control("field", "Title", { inForm: true }),
  control("field", "Message", { inForm: true }),
  control("field", "Link (optional)", { inForm: true }),
  control("switch", "Also send as a push message", { inForm: true }),
  control("button", "Send", { submits: true, opens: true }),
  control("button", "Delete “Dark mode”", { within: "Dark mode" }),
])

describe("finding what is meant", () => {
  const found = (said: string, controls = NEWS.controls) => {
    const match = findControl(said, controls)
    if (!match) return null
    return "item" in match
      ? match.item.name
      : match.between.map(({ name }) => name)
  }

  it("goes by the name, however it is written", () => {
    assert.equal(found("Send"), "Send")
    assert.equal(found("the send button"), "Send")
    assert.equal(found("Link"), "Link (optional)")
    assert.equal(found("the link field"), "Link (optional)")
    assert.equal(found("waiting list"), "Waiting list 3 waiting")
    assert.equal(found("whats new tab"), "What's new")
    assert.equal(found("push"), "Also send as a push message")
    assert.equal(found("Archive"), null)
  })

  it("knows that a button can say it in other words", () => {
    const folder = [
      control("button", "Cancel"),
      control("button", "Make folder"),
      control("field", "Name"),
    ]
    assert.equal(found("create folder", folder), "Make folder")
    assert.equal(found("the create button", folder), "Make folder")
    assert.equal(found("submit", NEWS.controls), "Send")
    assert.equal(found("make a cake", folder), null)
    // What is called that comes first.
    assert.equal(
      found("create folder", [...folder, control("button", "Create folder")]),
      "Create folder"
    )
  })

  it("prefers what is called that to what is only beside it", () => {
    const card = [
      control("link", "Open Morning news", { within: "Morning news" }),
      control("link", "Kim", { within: "Morning news" }),
      control("button", "Star this workflow", { within: "Morning news" }),
    ]
    assert.equal(found("morning news", card), "Open Morning news")
    assert.equal(found("star morning news", card), "Star this workflow")
    // Without the one that opens it, it isn't something else on the card.
    assert.equal(found("morning news", card.slice(1)), null)
  })

  it("tells two with the same name apart by what they belong to", () => {
    const rows = [
      control("button", "Edit", { within: "Invoices" }),
      control("button", "Edit", { within: "Reminders" }),
    ]
    assert.deepEqual(labelsOf(rows), ["Edit (Invoices)", "Edit (Reminders)"])
    assert.deepEqual(found("edit", rows), ["Edit", "Edit"])
    // What is offered as an answer finds exactly that one.
    const picked = findControl("Edit (Reminders)", rows)
    assert.ok(picked && "item" in picked && picked.item === rows[1])
    const said = findControl("edit reminders", rows)
    assert.ok(said && "item" in said && said.item === rows[1])
  })

  it("prefers what can be used on the page itself", () => {
    const twice = [
      control("link", "Credentials", { frame: true }),
      control("button", "Credentials", { off: true }),
      control("link", "Credentials", { within: "Set up" }),
    ]
    const match = findControl("credentials", twice)
    assert.ok(match && "item" in match && match.item === twice[2])
  })
})

describe("what is asked first", () => {
  const care = (wanted: Care, ...controls: Control[]) => {
    for (const item of controls)
      assert.equal(careToPress(item), wanted, `${item.kind} ${item.name}`)
  }

  it("shows things without asking", () => {
    care(
      "free",
      control("link", "Accounts"),
      control("tab", "Runs"),
      control("button", "New folder"),
      control("button", "Cancel"),
      control("button", "Send", { submits: true, opens: true, mark: "free" }),
      control("menu item", "Rename…")
    )
  })

  it("asks before anything is saved, sent or started", () => {
    care(
      "ask",
      control("button", "Save changes", { submits: true }),
      control("button", "Create folder", { submits: true, inForm: true }),
      control("button", "Send it", { answers: "yes" }),
      control("button", "Run now"),
      control("button", "Something nobody has thought of")
    )
  })

  it("never deletes, and leaves money, files and sign-ins to the person", () => {
    care(
      "never",
      control("button", "Delete “Dark mode”"),
      control("menu item", "Remove"),
      control("button", "Discard", { answers: "yes" }),
      control("button", "Empty trash"),
      control("button", "Yes", { red: true, answers: "yes" })
    )
    care(
      "theirs",
      control("button", "Upgrade to Pro"),
      control("button", "Continue with Google"),
      control("button", "Upload files"),
      control("link", "Get a key", { leaves: true })
    )
    assert.equal(
      careToFill(control("field", "API key", { secret: true })),
      "theirs"
    )
    // A page can't make a deletion harmless by a mark meant for something else.
    care("never", control("button", "Delete all", { mark: "free" }))
  })

  it("goes by what the page says, where the name doesn't tell", () => {
    // "Start over" in a conversation about a file deletes it, and "Change photo" needs a file from their computer.
    care("never", control("menu item", "Start over", { mark: "never" }))
    care("never", control("link", "Start over", { mark: "never" }))
    care("theirs", control("button", "Change photo", { mark: "theirs" }))
    // In a window nothing counts yet, unless the page says so.
    care("free", control("button", "Check my answers", { inForm: true }))
    care(
      "ask",
      control("button", "Check my answers", { inForm: true, mark: "ask" })
    )
    care("free", control("button", "Something new", { mark: "free" }))
    assert.equal(
      careToFill(control("field", "Notes", { inForm: true, mark: "ask" })),
      "ask"
    )
  })

  it("asks before a switch that counts at once, and not in a form", () => {
    const push = control("switch", "Push messages")
    assert.equal(careToFill(push), "ask")
    assert.equal(careToFill({ ...push, inForm: true }), "free")
    assert.equal(careToFill({ ...push, mark: "free" }), "free")
    assert.equal(careToFill(control("field", "Title")), "free")
    assert.equal(careToFill(control("list", "Sort by")), "free")
    assert.equal(careToFill(control("list", "Status of “Login”")), "ask")
  })
})

describe("what is on the screen", () => {
  it("is told to an AI by name, without what is typed or whose it is", () => {
    const text = screenText(
      screen([
        ...NEWS.controls,
        control("field", "Email", { filled: true }),
        control("field", "API key", { secret: true }),
        control("field", "Notes", { filled: true, wrote: "Buy milk" }),
        control("button", "Suspend", { personal: true, within: "Kim Example" }),
        control("list", "Text size", { value: "Default", options: ["Small"] }),
      ]),
      forAi
    )
    assert.match(text, /^The page is "What's new"\./)
    assert.match(text, /"Title" \(empty\)/)
    assert.match(text, /"Email" \(filled in\)/)
    assert.match(text, /"API key" \(only they can fill it in\)/)
    assert.match(text, /"Notes" \(you wrote: "Buy milk"\)/)
    assert.match(text, /"Text size" \(now "Default"; has "Small"\)/)
    assert.match(text, /There is 1 more with names or details/)
    assert.doesNotMatch(text, /Kim|Suspend|Delete|Credentials/)
  })

  it("tells an AI what can be done with each of several people, and not who they are", () => {
    const people = ["Kim Example", "Sam Example", "Ada Example"]
    const text = screenText(
      screen(
        people.flatMap((within) => [
          control("button", "Email invite", {
            within,
            belongsToSomeone: true,
          }),
          control("button", `Actions for ${within}`, {
            within,
            personal: true,
          }),
        ])
      ),
      forAi
    )
    assert.match(text, /"Email invite" \(3 of these; they pick which one\)/)
    assert.equal(text.split("Email invite").length, 2)
    assert.match(text, /There are 3 more with names or details/)
    assert.doesNotMatch(text, /Example/)

    // Of a single one there is nothing to pick.
    const single = screenText(
      screen([
        control("button", "Approve", {
          within: "Pay Kim",
          belongsToSomeone: true,
        }),
      ]),
      forAi
    )
    assert.match(single, /"Approve"/)
    assert.doesNotMatch(single, /Kim|of these/)
  })

  it("hides an email address wherever it is", () => {
    const text = screenText(
      screen([control("button", "Remind kim@example.com")], {
        over: {
          title: "Write to kim@example.com?",
          text: "Sent to a.b@c.org.",
        },
      })
    )
    assert.doesNotMatch(text, /@/)
    assert.match(text, /only what is in it can be used/)
  })

  it("stays short on a long page", () => {
    const rows = Array.from({ length: 400 }, (_, index) =>
      control("button", `Open the workflow number ${index}`)
    )
    const text = screenText(screen(rows))
    assert.ok(text.length < 3_000, String(text.length))
    assert.match(text, /and 365 more/)
  })

  it("is told to a person in a sentence", () => {
    assert.equal(
      lookText(NEWS, forAi),
      "This is “What's new”. You can press Accounts, Waiting list, What's new, Feedback and Send, or fill in or change Title, Message, Link and Also send as a push message."
    )
    assert.match(lookText(screen([])), /nothing to press here/)
    // It may be among what an AI hears of the conversation later on.
    assert.equal(
      lookText(
        screen([
          control("button", "Create account"),
          control("button", "Actions for Kim Example", { personal: true }),
          control("link", "kim@example.com", { leaves: true }),
        ])
      ),
      "This is “What's new”. You can press Create account."
    )
  })
})

test("what came of it is told in the app's own words", () => {
  const nothing: Change = {
    page: null,
    window: null,
    menu: [],
    messages: [],
    problems: [],
  }
  assert.equal(changeText(nothing), "")
  assert.equal(
    changeText({ ...nothing, messages: ["Sent to 3 people"] }),
    "Sent to 3 people."
  )
  assert.equal(
    changeText({ ...nothing, problems: ["Write a title."] }),
    "It says: Write a title."
  )
  assert.equal(
    changeText({
      ...nothing,
      window: {
        title: "Send this to 3 people?",
        text: "",
        asks: { yes: ["Send it"], no: "Not yet" },
      },
    }),
    "Send this to 3 people?"
  )
  assert.equal(
    changeText({
      ...nothing,
      window: { title: "New folder", text: "", asks: null },
    }),
    "“New folder” is open."
  )
  assert.equal(
    changeText({ ...nothing, menu: ["Rename", "Duplicate"] }),
    "It has Rename and Duplicate."
  )
  assert.equal(changeText({ ...nothing, page: "Assets" }), "This is “Assets”.")
})

describe("using a page without an AI", () => {
  const scene = (more: Partial<Scene> = {}): Scene => ({
    path: "/admin/announcements",
    canvas: null,
    isAdmin: true,
    today: "2026-12-23",
    screen: () => NEWS,
    ...more,
  })
  const steps = (said: string, where = scene()) => {
    const meant = understand(said, where)
    return meant.kind === "do"
      ? meant.steps.map((step) =>
          [step.do, ...Object.values(step.with)].join(" | ")
        )
      : meant.kind
  }

  const cases: Record<string, string[]> = {
    "type Hello everyone, it's here! in the title": [
      "fill_in | the title | Hello everyone, it's here!",
    ],
    'write "See you in June" in the message': [
      "fill_in | the message | See you in June",
    ],
    "set the title to Tom & Jerry, 50% off": [
      "fill_in | the title | Tom & Jerry, 50% off",
    ],
    "in the message write we have a new step": [
      "fill_in | the message | we have a new step",
    ],
    "the title should be Hello": ["fill_in | the title | Hello"],
    "clear the title": ["fill_in | the title | "],
    "turn on push": ["fill_in | push | on"],
    "press send": ["press | send"],
    "send it": ["press | send"],
    "click on the send button": ["press | the send button"],
    "press teh send button": ["press | teh send button"],
    "open the feedback tab": ["press | feedback"],
    "what can i do here": ["look"],
    "read this page to me": ["read_page"],
    "go to the bottom": ["scroll | bottom"],
    "scroll down a bit": ["scroll | down"],
    "close this window": ["press | close"],
    // Two in one sentence, and an "and" that belongs to the text.
    "fill in the title with Weekly news and press send": [
      "fill_in | the title | Weekly news",
      "press | send",
    ],
    "type buy milk and write code in the message": [
      "fill_in | the message | buy milk and write code",
    ],
    // What is set on the settings page can be asked for from anywhere.
    "turn on the minimap": [
      "open_page | /settings",
      "fill_in | Show minimap | on",
    ],
    "make the text size large": [
      "open_page | /settings",
      "fill_in | Text size | large",
    ],
    // A page isn't mistaken for what is on this one, nor anything else the app can do.
    credentials: ["open_page | /credentials"],
    "open payments": ["open_page | /admin/payments"],
    "turn on dark mode": ["set_theme | dark"],
    "play lofi": ["play_music | lofi"],
    "add my gemini key": ["add_credential | GEMINI"],
    "push a notification to all users": [
      "open_page | /admin/announcements",
      "look",
    ],
  }
  for (const [said, wanted] of Object.entries(cases))
    it(said, () => assert.deepEqual(steps(said), wanted))

  it("chooses how a list is sorted", () => {
    const workflows = screen([
      control("field", "Search workflows"),
      control("list", "Sort workflows", { value: "Last edited" }),
      control("button", "New workflow"),
    ])
    const there = scene({ path: "/workflows", screen: () => workflows })
    for (const said of ["sort by name", "sort them by the name"])
      assert.deepEqual(steps(said, there), ["fill_in | sort | name"], said)
  })

  it("takes what fits nothing else to be about the window that is open", () => {
    const over = { title: "Delay", text: "" }
    const delay = screen(
      [control("field", "How long"), control("list", "Unit")],
      { over }
    )
    const there = scene({ path: "/workflows/w1", screen: () => delay })
    const guess = (where: Scene) => {
      const meant = understand("set the amount to 12", where)
      return meant.kind === "do" ? [meant.steps, meant.sure < 0.75] : meant.kind
    }
    assert.deepEqual(guess(there), [
      [{ do: "fill_in", with: { field: "the amount", text: "12" } }],
      true,
    ])
    // On a page it can be anything.
    assert.equal(guess(scene()), "unknown")
  })

  it("goes on with what is on the page it opens", () => {
    assert.deepEqual(
      steps(
        "open what's new and type Hello in the title and press send",
        scene({ path: "/workflows" })
      ),
      [
        "open_page | /admin/announcements",
        "fill_in | the title | Hello",
        "press | send",
      ]
    )
    assert.deepEqual(steps("open settings and turn on snap to grid", scene()), [
      "open_page | /settings",
      "fill_in | Snap to grid | on",
    ])
  })

  it("uses what is in a window first", () => {
    const over = { title: "Send this to 3 people?", text: "" }
    const asking = screen(
      [
        control("button", "Not yet", { answers: "no" }),
        control("button", "Send it", { answers: "yes" }),
      ],
      { over }
    )
    const there = scene({ screen: () => asking })
    assert.deepEqual(steps("not yet", there), ["press | not yet"])
    assert.deepEqual(steps("send it", there), ["press | send"])
  })

  it("keeps the admin's pages to admins", () => {
    const someone = scene({
      isAdmin: false,
      path: "/workflows",
      screen: undefined,
    })
    assert.equal(steps("push a notification to all users", someone), "unknown")
    assert.deepEqual(steps("open what's new", someone), [
      "open_page | /notifications",
    ])
  })

  it("knows what the settings page calls its settings", () => {
    const page = readFileSync(
      join(import.meta.dirname, "../settings/components/settings-view.tsx"),
      "utf8"
    )
    for (const { name } of SETTINGS)
      assert.ok(page.includes(`label="${name}"`), name)
  })
})
