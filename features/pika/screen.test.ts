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
  toPress,
  type Change,
  type Control,
  type Kind,
  type Screen,
} from "./lib/screen"
import { pagesFor, pagesForAi } from "./lib/names"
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
      control("menu item", "Move to trash"),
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
      "open_page | /settings/editor",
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

  it("finds the pages of the admin panel by what people call them", () => {
    const at = (path: string) => scene({ path, screen: undefined })
    for (const [page, ways] of Object.entries({
      "/admin/announcements": [
        "open what's new in admin",
        "open whats new in the admin panel",
        "go to the whats new page in the admin panel",
        "open admin what's new",
      ],
      "/admin/waitlist": ["open the waiting list", "show me the waitlist"],
      "/admin/payments": ["open payments in admin", "go to admin payments"],
      "/admin/feedback": ["open feedback in the admin section"],
      "/admin": ["show me the accounts", "open all users", "open admin panel"],
      "/profile": ["open my account"],
      "/billing": ["open payments"],
      "/credentials": ["open credentials in the sidebar"],
    }))
      for (const said of ways)
        assert.deepEqual(
          steps(said, at("/workflows")),
          [`open_page | ${page}`],
          said
        )
  })

  it("knows a message to everyone, however an admin says it", () => {
    const written = ["open_page | /admin/announcements", "look"]
    for (const said of [
      "push a notification",
      "push a notification to users on what's new",
      "send everyone a notification",
      "send a notification to everyone that dark mode is here",
      "tell all users about dark mode",
      "create an announcement",
      "update what's new",
      "add something to what's new",
      "add a new what's new",
      "post on what's new that dark mode is here",
      "update a notification from the admin panel",
    ])
      assert.deepEqual(
        steps(said, scene({ path: "/workflows" })),
        written,
        said
      )
    // With a workflow open it can be about its steps.
    const canvas = [{ id: "1", type: "TELEGRAM_MESSAGE" }]
    for (const [said, isAdmin, wanted] of [
      ["push a notification to all users", true, written],
      ["push a notification to all users", false, "unknown"],
      ["update people in telegram when it fails", true, "unknown"],
    ] as const)
      assert.deepEqual(
        steps(said, scene({ path: "/workflows/w1", canvas, isAdmin })),
        wanted
      )
    // These are other things.
    for (const said of [
      "open what's new",
      "send a message to telegram",
      "add a push message step",
    ])
      assert.notDeepEqual(
        steps(said, scene({ path: "/workflows" })),
        written,
        said
      )
  })

  it("leaves to an AI what it can't find on the page", () => {
    const one = (said: string, where = scene()) => {
      const meant = understand(said, where)
      return meant.kind === "do" ? [steps(said, where), meant.sure] : meant.kind
    }
    assert.deepEqual(one("press the big green thing"), [
      ["press | the big green thing"],
      0.6,
    ])
    assert.deepEqual(
      one("click on what's new and send a message to everyone"),
      [["press | what's new", "open_page | /admin/announcements", "look"], 0.6]
    )
    assert.deepEqual(one("press nothing like it and type hello in the title"), [
      ["press | nothing like it", "fill_in | the title | hello"],
      0.6,
    ])
    assert.deepEqual(one("click on credentials in the sidebar"), [
      ["open_page | /credentials"],
      0.95,
    ])
    assert.deepEqual(one("type hello in the title and press enter"), [
      ["fill_in | the title | hello", "press | enter"],
      0.95,
    ])
    // The next page isn't open yet, so nobody can tell what is on it.
    assert.deepEqual(one("open settings and press the big green thing"), [
      ["open_page | /settings", "press | the big green thing"],
      0.95,
    ])
  })

  it("splits at what can be done next on a page", () => {
    const form = screen([
      control("field", "Title"),
      control("field", "Message"),
      control("button", "Save and send"),
      control("button", "Send"),
    ])
    const there = scene({ path: "/feedback", screen: () => form })
    for (const [said, wanted] of Object.entries({
      "type hello in the title and send it": [
        "fill_in | the title | hello",
        "press | send",
      ],
      "press save and send": ["press | save and send"],
      "type hello in the title and write good morning in the message": [
        "fill_in | the title | hello",
        "fill_in | the message | good morning",
      ],
      "type save and send in the title": [
        "fill_in | the title | save and send",
      ],
    }))
      assert.deepEqual(steps(said, there), wanted, said)
  })

  it("tells things with the same name apart by what they belong to", () => {
    const limits = screen([
      control("switch", "No limit", { within: "Per day, Free accounts" }),
      control("switch", "No limit", { within: "Per month, Free accounts" }),
      control("field", "Per month", { within: "Free accounts" }),
      control("field", "Per month", { within: "Pro accounts" }),
      control("button", "Rename", { within: "Invoices" }),
      control("button", "Rename", { within: "Daily jobs" }),
    ])
    const there = scene({ path: "/admin", screen: () => limits })
    for (const [said, wanted] of Object.entries({
      "turn off no limit per month for free accounts":
        "fill_in | no limit per month for free accounts | off",
      "set per month for free accounts to 500":
        "fill_in | per month for free accounts | 500",
      "rename daily jobs": "press | rename daily jobs",
    }))
      assert.deepEqual(steps(said, there), [wanted], said)
    const found = findControl("per month for pro accounts", limits.controls)
    assert.ok(found && "item" in found && found.exact)
    assert.equal(found.item, limits.controls[3])
  })

  it("opens what is on the page by a part of its name", () => {
    const plans = screen([
      control("tab", "Plans"),
      control("button", "New plan"),
      control("link", "Spanish from zero"),
      control("link", "Spanish cooking"),
      control("link", "Rust for the web"),
    ])
    const there = scene({
      path: "/campaigns/learning",
      screen: () => plans,
    })
    assert.deepEqual(steps("open rust", there), ["press | rust"])
    // There are two of these. Pressing says so, and asks.
    assert.deepEqual(steps("open my spanish", there), ["press | spanish"])
    assert.deepEqual(steps("open reports", there), ["open_workflow | reports"])
    // Another name for Billing, until something with that very name is in front of them.
    assert.deepEqual(steps("open invoices", there), ["open_page | /billing"])
    const list = screen([control("link", "Invoices")])
    assert.deepEqual(
      steps("open invoices", scene({ path: "/x", screen: () => list })),
      ["press | invoices"]
    )
    // A card is called "Open Invoices", with a menu beside it.
    const cards = screen([
      control("link", "Open Invoices", { within: "Invoices" }),
      control("button", "Actions for Invoices", { within: "Invoices" }),
      control("link", "Open Invoice reminder", { within: "Invoice reminder" }),
    ])
    const among = scene({ path: "/workflows", screen: () => cards })
    for (const said of ["open invoices", "press Invoices", "click invoices"])
      assert.match(steps(said, among)[0], /^press \| (open )?invoices$/i, said)
    const card = findControl("Invoices", cards.controls)
    assert.ok(card && "item" in card && card.exact)
    assert.equal(card.item, cards.controls[0])
    assert.deepEqual(steps("open credentials", there), [
      "open_page | /credentials",
    ])
  })

  it("opens and closes what the same button does both for", () => {
    const folds = (open: boolean, more: Partial<Screen> = {}) =>
      scene({
        path: "/workflows/w1",
        canvas: [{ id: "a", type: "DELAY" }],
        screen: () =>
          screen(
            [
              control("button", "Toggle Sidebar", { frame: true, open }),
              control("button", "Campaigns", { frame: true, open }),
              control("button", "Console", { open }),
              control("button", "Save"),
            ],
            more
          ),
      })
    for (const [said, name] of [
      ["the console", "Console"],
      ["the sidebar", "Toggle Sidebar"],
      ["campaigns", "Campaigns"],
    ]) {
      for (const verb of ["close", "hide", "collapse"]) {
        assert.deepEqual(steps(`${verb} ${said}`, folds(true)), [
          `press | ${name}`,
        ])
        const already = understand(`${verb} ${said}`, folds(false))
        assert.ok(already.kind === "say" && /already closed/.test(already.text))
      }
      assert.deepEqual(steps(`expand ${said}`, folds(false)), [
        `press | ${name}`,
      ])
      const already = understand(`expand ${said}`, folds(true))
      assert.ok(already.kind === "say" && /already open/.test(already.text))
    }
    assert.deepEqual(steps("open the console", folds(false)), [
      "press | Console",
    ])
    // A page with that name goes first, and a menu or a window is what is on top.
    assert.deepEqual(steps("close the menu", folds(true)), ["press | close"])
    assert.deepEqual(
      steps(
        "close the run history",
        folds(false, { over: { title: "Run history", text: "" } })
      ),
      ["press | close"]
    )
    const window = folds(true, { over: { title: "Sidebar", text: "" } })
    assert.deepEqual(steps("close the sidebar", window), ["press | close"])
    const there = understand("open the sidebar", window)
    assert.ok(there.kind === "say" && /already open/.test(there.text))
    // What is called that in full is what they mean.
    const both = scene({
      path: "/executions",
      screen: () =>
        screen([
          control("button", "More", { open: false }),
          control("button", "Show more"),
          control("button", "Hide details", { open: true }),
        ]),
    })
    assert.deepEqual(steps("show more", both), ["press | show more"])
    assert.deepEqual(steps("hide details", both), ["press | hide details"])
    assert.deepEqual(steps("hide the details", both), ["press | Hide details"])
    assert.deepEqual(steps("show the more menu", both), ["press | More"])
    // An AI hears which are open.
    const { screen: now } = folds(true)
    assert.match(screenText(now!()), /"Console" \(open now\)/)
  })

  it("shows and hides what there is a switch for", () => {
    const there = scene({ path: "/workflows", screen: () => screen([]) })
    assert.deepEqual(steps("hide the minimap", there), [
      "open_page | /settings/editor",
      "fill_in | Show minimap | off",
    ])
    assert.deepEqual(steps("show the minimap", there), [
      "open_page | /settings/editor",
      "fill_in | Show minimap | on",
    ])
    assert.deepEqual(steps("show my credentials", there), [
      "open_page | /credentials",
    ])
  })

  it("ticks and unticks several at once, like job boards", () => {
    const boards = ["LinkedIn", "Internshala", "Shine", "Remote OK", "Naukri"]
    const box = (name: string, on: boolean) =>
      control("tick box", name, { on, within: "Where to look", inForm: true })
    const job = (on: string[]): Screen =>
      screen(
        [
          control("field", "Job title", { inForm: true }),
          ...boards.map((name) => box(name, on.includes(name))),
          control("tick box", "Descriptions", { on: true, within: "More" }),
          control("button", "Save", { submits: true }),
        ],
        { over: { title: "Job search", text: "" }, settings: true }
      )
    const there = scene({
      path: "/workflows/w1",
      canvas: [{ id: "a", type: "JOB_SCRAPER" }],
      screen: () => job(["LinkedIn", "Internshala", "Shine"]),
    })
    const only = ["fill_in | Internshala | off", "fill_in | Shine | off"]
    for (const said of [
      "only select linked in and untick other job boards",
      "only select linkedin",
      "select only LinkedIn and untick the others",
      "just tick linkedin and uncheck the rest",
      "keep linkedin and untick all the other job boards",
      "untick all the others and only select linkedin",
      "untick everything except linkedin",
      "deselect all job boards but linkedin",
      "please select linkedin only",
    ])
      assert.deepEqual(steps(said, there), only, said)
    assert.deepEqual(steps("only select linkedin and save", there), [
      ...only,
      "press | save",
    ])
    assert.deepEqual(steps("only select naukri and remote ok", there), [
      "fill_in | Naukri | on",
      "fill_in | Remote OK | on",
      "fill_in | LinkedIn | off",
      ...only,
    ])
    assert.deepEqual(steps("untick internshala and shine", there), only)
    assert.deepEqual(steps("unselect shine", there), ["fill_in | Shine | off"])
    assert.deepEqual(steps("tick naukri", there), ["fill_in | Naukri | on"])
    // Selecting what is selected doesn't turn it off.
    const already = understand("select linkedin", there)
    assert.ok(already.kind === "say" && /already/.test(already.text))

    // An AI hears their names, and not how the step is set.
    const heard = screenText(job(["LinkedIn"]))
    assert.match(heard, /"LinkedIn", "Internshala"/)
    assert.match(heard, /You aren't told which of these are on/)
    assert.doesNotMatch(heard, /"(LinkedIn|Shine)" \((on|off)\)/)
    assert.equal(findControl("linked in", job([]).controls)?.exact, true)

    // "Save" is the button, and not a field that begins with it.
    const saves = [
      control("switch", "Save full job descriptions"),
      control("field", "Save the result as"),
      control("button", "Save search"),
      control("list", "Save listings to"),
    ]
    const save = toPress(findControl("save", saves)!)
    assert.ok("item" in save && save.item.name === "Save search")
  })

  it("takes the whole name before a part of it", () => {
    const there = scene({
      path: "/settings",
      screen: () =>
        screen([
          control("switch", "Email notifications", { on: false }),
          control("button", "Turn on notifications"),
          control("switch", "Reduce motion", { on: true }),
          control("tab", "Pro"),
          control("button", "Choose Pro"),
        ]),
    })
    assert.deepEqual(steps("choose pro", there), ["press | choose pro"])
    assert.deepEqual(steps("open pro", there), ["press | pro"])
    // Said once more, it stays on.
    assert.deepEqual(steps("reduce motion", there), [
      "fill_in | reduce motion | on",
    ])
  })

  it("says what there is when asked what can be pressed", () => {
    const there = scene({ path: "/workflows", screen: () => screen([]) })
    for (const said of [
      "what can i press",
      "what can i press here",
      "what else can i do here",
      "what can i change on this page",
      "whats here",
    ])
      assert.deepEqual(steps(said, there), ["look"], said)
  })

  it("chooses what only one list has, and names what a window is about", () => {
    const over = { title: "Share Invoices", text: "" }
    const share = screen(
      [
        control("list", "Who can see this workflow", {
          value: "Private",
          options: ["Private", "Public"],
        }),
        control("list", "Kind", { options: ["Daily", "Weekly"] }),
        control("field", "Description"),
        control("field", "Folder name"),
        control("button", "Cancel"),
        control("button", "Save"),
      ],
      { over }
    )
    const there = scene({ path: "/workflows/w1", screen: () => share })
    for (const [said, wanted] of Object.entries({
      cancel: "press | cancel",
      "choose public": "fill_in | Who can see this workflow | Public",
      "make it public": "fill_in | Who can see this workflow | Public",
      "select the weekly option": "fill_in | Kind | Weekly",
      "call it Logos": "fill_in | name | Logos",
    }))
      assert.deepEqual(steps(said, there), [wanted], said)
    assert.deepEqual(
      steps("press New folder and call it Logos", scene({ path: "/assets" })),
      ["press | New folder", "fill_in | name | Logos"]
    )
    assert.deepEqual(
      steps("open what's new and set the title to Hello", scene()),
      ["open_page | /admin/announcements", "fill_in | the title | Hello"]
    )
  })

  it("saves the window that was just opened, and not what is behind it", () => {
    const canvas = [{ id: "1", type: "DELAY" }]
    const editor = scene({ path: "/workflows/w1", canvas, screen: undefined })
    assert.deepEqual(
      steps("open the Delay settings, set the unit to hours and save", editor),
      ["open_step | Delay", "fill_in | the unit | hours", "press | save"]
    )
    assert.deepEqual(
      steps("add gmail and save", editor).at(-1),
      "save_workflow"
    )
    assert.deepEqual(
      steps("press Share, choose public and save it", scene({ canvas })),
      ["press | Share", "press | public", "press | save"]
    )
  })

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

  it("searches with the search field of the page", () => {
    const syllabus = screen([
      control("field", "Search topics"),
      control("list", "Show topics"),
      control("tab", "Syllabus"),
    ])
    const there = scene({
      path: "/campaigns/learning/p1",
      screen: () => syllabus,
    })
    for (const said of [
      "search for food",
      "find food",
      "search topics for food",
      "look for food",
      "filter the topics by food",
    ])
      assert.deepEqual(
        steps(said, there),
        ["fill_in | Search topics | food"],
        said
      )
    // What is looked for somewhere else, isn't looked for here.
    assert.deepEqual(steps("search my workflows for food", there), [
      "search | workflows | food",
    ])
    assert.deepEqual(steps("clear the search", there), [
      "fill_in | the search | ",
    ])
    // Pika looks through these itself, and says what there is. Not in a window over them.
    const fields = [control("field", "Search workflows")]
    const list = (more: Partial<Screen> = {}) =>
      scene({ path: "/workflows", screen: () => screen(fields, more) })
    assert.deepEqual(steps("find invoices", list()), [
      "search | workflows | invoices",
    ])
    assert.deepEqual(
      steps("find gmail", list({ over: { title: "Add a step", text: "" } })),
      ["fill_in | Search workflows | gmail"]
    )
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
      "open_page | /settings/editor",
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
    assert.equal(steps("cancel", there), "stop")
    assert.deepEqual(steps("not yet", there), ["press | not yet"])
    assert.deepEqual(steps("send it", there), ["press | send it"])
  })

  it("keeps the admin's pages to admins", () => {
    const someone = scene({
      isAdmin: false,
      path: "/workflows",
      screen: undefined,
    })
    for (const [said, wanted] of Object.entries({
      "push a notification to all users":
        "Only an admin can send a message to everyone.",
      "open what's new in the admin panel": "Only an admin can open that page.",
      "open the waiting list": "Only an admin can open that page.",
      "go to admin": "Only an admin can open that page.",
    })) {
      const meant = understand(said, someone)
      assert.equal(meant.kind === "say" && meant.text, wanted, said)
    }
    assert.deepEqual(steps("open what's new", someone), [
      "open_page | /notifications",
    ])
  })

  it("opens no page that an admin hid, except for an admin", () => {
    const hidden = ["/campaigns/learning"]
    const open = (isAdmin: boolean) =>
      pagesFor(isAdmin, hidden).map(({ id }) => id)
    assert.ok(!open(false).some((id) => id.startsWith(hidden[0])))
    assert.ok(open(false).includes("/settings/sidebar"))
    assert.ok(open(true).includes("/campaigns/learning/files"))
    assert.ok(!pagesForAi(false, hidden).join().includes(hidden[0]))
    assert.ok(!open(false).includes("/admin/pages"))
  })

  it("knows what the settings are called, and which page has them", () => {
    const parts: Record<string, string> = {
      "/settings": "appearance-settings",
      "/settings/editor": "editor-settings",
    }
    for (const { name, page } of SETTINGS) {
      const file = `../settings/components/${parts[page]}.tsx`
      const source = readFileSync(join(import.meta.dirname, file), "utf8")
      assert.ok(source.includes(`label="${name}"`), name)
    }
  })
})
