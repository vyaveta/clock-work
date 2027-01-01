import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, it } from "node:test"
import {
  asksFirst,
  COMMAND_IDS,
  COMMANDS,
  isForAdmins,
  toStep,
} from "./lib/commands"
import { respond, type Waiting } from "./lib/conversation"
import { describeSpec, describeStep } from "./lib/describe"
import type { Scene, Understanding } from "./lib/meaning"
import {
  CLEAR,
  CREDENTIAL_CHOICES,
  labelsFor,
  NODE_CHOICES,
  PAGES,
  pick,
  type Named,
} from "./lib/names"
import {
  parseSchedule,
  parseWait,
  takeDate,
  takeWeeklyHours,
} from "./lib/phrases"
import { readWords, textOf } from "./lib/text"
import { doing } from "./lib/topics/quests"
import { understand } from "./lib/understand"
import { correct } from "./lib/words"

const TODAY = "2026-12-23"
const home: Scene = {
  path: "/workflows",
  canvas: null,
  isAdmin: false,
  today: TODAY,
}
const editor: Scene = {
  ...home,
  path: "/workflows/abc",
  canvas: [
    { id: "a", type: "MANUAL_TRIGGER" },
    { id: "b", type: "DELAY" },
    { id: "c", type: "GMAIL_SEND" },
  ],
}

/** Short enough to read down a table: "open_page /credentials", "add_steps DELAY(10 minutes) > GMAIL_SEND". */
function short(meant: Understanding): string {
  switch (meant.kind) {
    case "do":
      return meant.steps
        .map((step) => {
          const values = Object.entries(step.with as object).map(
            ([key, value]) =>
              key === "steps"
                ? value
                    .map(
                      (spec: { node: string; wait?: string; when?: string }) =>
                        spec.node +
                        (spec.wait || spec.when
                          ? `(${spec.wait ?? spec.when})`
                          : "")
                    )
                    .join(" > ")
                : /^(page|service|station|action|theme|what|subject|name|words|topic|question|about)$/.test(
                      key
                    )
                  ? String(value)
                  : `${key}=${value}`
          )
          return [step.do, ...values].join(" ")
        })
        .join(" + ")
    case "ask":
      return `ask ${meant.wanted.do}.${meant.wanted.field}`
    case "choose":
      return `choose ${meant.options.map((option) => option.label).join(" | ")}`
    case "say":
      return "say"
    case "stop":
      return meant.bye ? "bye" : "stop"
    case "unknown":
      return "unknown"
  }
}

function table(scene: Scene, rows: Record<string, string>) {
  for (const [said, wanted] of Object.entries(rows))
    it(said || "(nothing)", () =>
      assert.equal(short(understand(said, scene)), wanted)
    )
}

describe("opening pages", () =>
  table(home, {
    "open credentials": "open_page /credentials",
    "Hey Pika, can you open my credentials please?": "open_page /credentials",
    "opne crednetials": "open_page /credentials",
    credentials: "open_page /credentials",
    "go to settings": "open_page /settings",
    "take me to billing": "open_page /billing",
    "show me my runs": "open_page /executions",
    "open the learning page": "open_page /campaigns/learning",
    "show my learning plans": "open_page /campaigns/learning",
    "open job campaign": "open_page /campaigns/jobs",
    "i want to see my drafts": "open_page /campaigns/jobs/prepared",
    "career profile": "open_page /campaigns/jobs/profile",
    "show me the sent emails": "open_page /emails",
    "open pika settings": "open_page /pika",
    home: "open_page /",
    "go home": "open_page /",
    "take me back home please": "open_page /",
    "take me to the dashboard": "open_page /",
    "where are my assets?": "open_page /assets",
    "open admin panel": "say",
    "go back": "go_back",
    "open my last workflow": "open_workflow",
    "open my invoice workflow": "open_workflow invoice",
    "open workflow Daily Digest": "open_workflow Daily Digest",
    "could you open up the credentials page for me": "open_page /credentials",
    "what are my credentials": "open_page /credentials",
    "pull up my workflows": "open_page /workflows",
    "open invoices report": "open_workflow invoices report",
  }))

describe("making workflows", () =>
  table(home, {
    "create a workflow": "create_workflow",
    "make me a new workflow called daily digest":
      "create_workflow Daily digest",
    "create a workflow called Daily jobs with a schedule, job search and Gmail":
      "create_workflow Daily jobs SCHEDULE_TRIGGER > JOB_SCRAPER > GMAIL_SEND",
    "build an automation with a webhook, gemini and slack":
      "create_workflow WEBHOOK_TRIGGER > GEMINI > SLACK_MESSAGE",
    "create a workflow named Invoices and add a webhook trigger and gmail":
      "create_workflow Invoices WEBHOOK_TRIGGER > GMAIL_SEND",
    "create a workflow with gmail":
      "create_workflow MANUAL_TRIGGER > GMAIL_SEND",
    "create an invoice workflow": "create_workflow Invoice",
    "create a new workflow for my newsletter": "create_workflow Newsletter",
    "whenever i get an email summarise it and send it to telegram":
      "create_workflow GMAIL_TRIGGER > GEMINI > TELEGRAM_MESSAGE",
    "make a workflow that reads new rows from google sheets and sends a slack message":
      "create_workflow MANUAL_TRIGGER > GOOGLE_SHEETS > SLACK_MESSAGE",
    "start a new workflow with a 10 minute delay then whatsapp":
      "create_workflow MANUAL_TRIGGER > DELAY(10 minutes) > WHATSAPP_MESSAGE",
    "make a workflow that checks my email and tells me on slack":
      "create_workflow GMAIL_TRIGGER > SLACK_MESSAGE",
    "create a workflow that finds remote jobs every morning at 8 and emails me the results":
      "create_workflow SCHEDULE_TRIGGER(every morning at 8) > JOB_SCRAPER > GMAIL_SEND",
    "automate sending a summary of the news to telegram every day at 7pm":
      "create_workflow SCHEDULE_TRIGGER(every day at 7pm) > RSS_READ > GEMINI > TELEGRAM_MESSAGE",
    "make a workflow when someone fills a google form send me a whatsapp message":
      "create_workflow GOOGLE_FORM_TRIGGER > WHATSAPP_MESSAGE",
    "make me a flow which checks my inbox, uses chatgpt to summarize and posts to discord":
      "create_workflow GMAIL_TRIGGER > OPENAI > DISCORD_MESSAGE",
    "make a workflow that summarises the news with claude and posts it to slack every day at 9":
      "create_workflow SCHEDULE_TRIGGER(every day at 9) > RSS_READ > ANTHROPIC > SLACK_MESSAGE",
    "create a workflow with gmail and run it every day at 9":
      "create_workflow SCHEDULE_TRIGGER(every day at 9) > GMAIL_SEND",
    "create new workflow and open credentials":
      "create_workflow + open_page /credentials",
  }))

describe("steps in the open workflow", () =>
  table(editor, {
    "add a delay": "add_steps DELAY",
    "add a 10 minute delay": "add_steps DELAY(10 minutes)",
    "add delay of 2 hours": "add_steps DELAY(2 hours)",
    "wait 10 minutes": "add_steps DELAY(10 minutes)",
    "add wait for half an hour": "add_steps DELAY(30 minutes)",
    "add gmail and slack": "add_steps GMAIL_SEND > SLACK_MESSAGE",
    "add a delay, then gmail": "add_steps DELAY > GMAIL_SEND",
    "add a delay of five minutes and then send an email":
      "add_steps DELAY(5 minutes) > GMAIL_SEND",
    "put a delay in here": "add_steps DELAY",
    "add telegram and connect it to the delay":
      "add_steps TELEGRAM_MESSAGE after=Delay",
    "make it run every day at 9": "add_steps SCHEDULE_TRIGGER(every day at 9)",
    "add a 10 minute delay and save":
      "add_steps DELAY(10 minutes) + save_workflow",
    "save and run it": "save_workflow + run_workflow",
    "add slack after the delay": "add_steps SLACK_MESSAGE after=Delay",
    "add a delay before gmail": "add_steps DELAY before=Gmail",
    "insert telegram between the delay and gmail":
      "add_steps TELEGRAM_MESSAGE after=Delay before=Gmail",
    "add notion after the slack": "say",
    "add a schedule for every monday at 9am":
      "add_steps SCHEDULE_TRIGGER(every monday at 9am)",
    "run it every weekday at 8:30":
      "add_steps SCHEDULE_TRIGGER(every weekday at 8:30)",
    "add an ai node": "choose Gemini | Groq | OpenRouter",
    "add a node": "ask add_steps.steps",
    "add github trigger": "add_steps GITHUB_TRIGGER",
    "add a github node": "add_steps GITHUB",
    "add chat gpt": "add_steps OPENAI",
    "add a loop": "add_steps FOR_EACH",
    "put a google sheets node on the canvas": "add_steps GOOGLE_SHEETS",
    "add slack to my invoice workflow":
      "open_workflow invoice + add_steps SLACK_MESSAGE",
    "connect the delay to gmail": "connect_steps from=Delay to=Gmail",
    save: "save_workflow",
    "run it": "run_workflow",
    "run my invoice workflow": "run_workflow invoice",
    "rename this workflow to Invoices": "rename_workflow Invoices",
    "rename workflow": "ask rename_workflow.name",
    "delete the delay": "say",
    "add the thing": "unknown",
  }))

describe("steps with no workflow open", () =>
  table(home, {
    "add a delay node": "choose New workflow with Delay | Open my workflows",
  }))

describe("learning plans", () =>
  table(home, {
    "start a new learning campaign": "ask start_learning.subject",
    "new learning plan": "ask start_learning.subject",
    "Start learning Python, 5 hours a week":
      "start_learning Python hoursPerWeek=5",
    "teach me spanish as a beginner, by June":
      "start_learning Spanish finishBy=2027-06-01 level=beginner",
    "I want to learn Node.js in 3 months, 1 hour a day, so I can get a job":
      "start_learning Node.js goal=Get a job hoursPerWeek=7 finishBy=2027-03-23",
    "learn deep learning in depth": "start_learning Deep learning depth=deep",
    "learn C++ from scratch": "start_learning C++ level=beginner",
    "start a python course": "start_learning Python",
    "i want to get better at public speaking": "start_learning Public speaking",
    "start a new learning campaign on data science for beginners finishing in june":
      "start_learning Data science finishBy=2027-06-30 level=beginner",
    "make a roadmap for system design at an advanced level":
      "start_learning System design level=advanced",
    "I want to study data structures and algorithms for 10 hrs/week before march":
      "start_learning Data structures and algorithms hoursPerWeek=10 finishBy=2027-03-01",
    "learn python every day for 30 minutes":
      "start_learning Python hoursPerWeek=3.5",
    "learn how to build and run docker images":
      "start_learning How to build and run docker images",
    "learn front-end development": "start_learning Front-end development",
    "learn react and open credentials":
      "start_learning React + open_page /credentials",
    "continue my python plan": "open_learning_plan python",
    "open my learning plan for python": "open_learning_plan python",
    "continue my course on public speaking":
      "open_learning_plan public speaking",
  }))

describe("languages to learn", () =>
  table(home, {
    "learn mandarin": "open_language Mandarin",
    "I want to learn Spanish": "open_language Spanish",
    "teach me chinese": "open_language Chinese",
    "start learning japanese from scratch": "open_language Japanese",
    "help me learn the Hindi language": "open_language Hindi",
    "learn a new language": "open_page /campaigns/learning/languages",
    "what languages can I learn?": "open_page /campaigns/learning/languages",
    "show my languages": "open_page /campaigns/learning/languages",
    "open my flashcards": "open_page /campaigns/learning/languages",
    "let's talk in Spanish": "open_language Spanish part=talk",
    "can you talk to me in French?": "open_language French part=talk",
    "speak German with me": "open_language German part=talk",
    "have a conversation in Italian": "open_language Italian part=talk",
    "practise my mandarin": "open_language Mandarin part=practice",
    "quiz me on my Mandarin words": "open_language Mandarin part=practice",
    "practise my Mandarin tones": "open_language Mandarin part=practice",
    "work on my French pronunciation": "open_language French part=practice",
    "practise speaking Spanish": "open_language Spanish part=talk",
    "review my japanese vocabulary": "open_language Japanese",
    "open Mandarin": "open_language Mandarin",
    // With hours, a date or the word for it, it is a plan they want.
    "learn Spanish for 5 hours a week": "start_learning Spanish hoursPerWeek=5",
    "start a learning plan for Spanish": "start_learning Spanish",
    // Something else with a language in its name.
    "learn chinese cooking": "start_learning Chinese cooking",
    "learn how to speak in public": "start_learning How to speak in public",
    "talk to me": "set_speech on=true",
  }))

const reading: Scene = { ...home, path: "/campaigns/learning/files/abc" }

describe("files to talk about", () => {
  table(home, {
    "open my files": "open_page /campaigns/learning/files",
    "show my pdfs": "open_page /campaigns/learning/files",
    "where are my files": "open_page /campaigns/learning/files",
    "upload a pdf": "open_page /campaigns/learning/files",
    "I want to upload my lease.pdf": "open_page /campaigns/learning/files",
    "upload a file so you can explain it":
      "open_page /campaigns/learning/files",
    "open my uploads": "choose Open Assets | Open Files",
    "open lease.pdf": "open_file lease",
    "opne my lease flie": "open_file lease",
    "explain my lease PDF to me": "open_file lease start=explain",
    "can you read my lease pdf": "open_file lease start=explain",
    "study my textbook pdf": "open_file textbook start=explain",
    "open my thesis document and explain it": "open_file thesis start=explain",
    "quiz me on my biology notes file": "open_file biology notes start=quiz",
    "what are the key points of my contract pdf":
      "open_file contract start=points",
    "what does my lease file say about the deposit?":
      "ask_files What does it say about the deposit? file=lease",
    "what does my lease say about pets":
      "ask_files What does it say about pets? file=lease",
    "Search my files for the deadline":
      "ask_files What do my files say about the deadline?",
    "find the deposit in my lease.pdf":
      "ask_files What does it say about the deposit? file=lease",
    "ask my contract file whether I can cancel early":
      "ask_files Does it say whether I can cancel early? file=contract",
    "how high is the deposit according to my lease file":
      "ask_files How high is the deposit? file=lease",
    "How many files can I add?": "check files",
    "how many pages can a pdf have": "check files",
    "delete my lease file": "say",
  })
  table(reading, {
    "explain this": "open_file start=explain",
    "what is this about?": "open_file start=explain",
    "quiz me": "open_file start=quiz",
    "what are the key points?": "open_file start=points",
    "what does it say about rent": "ask_files What does it say about rent?",
    "how high is the deposit in this file?":
      "ask_files How high is the deposit?",
    "open my files": "open_page /campaigns/learning/files",
  })
  table(editor, {
    "add a document": "add_steps GOOGLE_DOCS",
    "upload a pdf": "open_page /campaigns/learning/files",
    "how do I add a Notion database": "add_steps NOTION",
  })
  it("leaves what could be about anything to an AI, if there is one", () => {
    const meant = understand("what does my lease say about pets", home)
    assert.ok("sure" in meant && meant.sure < CLEAR)
  })
})

describe("code to understand", () => {
  table(home, {
    "open my codebases": "open_page /campaigns/learning/codebases",
    "go to the codebases page": "open_page /campaigns/learning/codebases",
    "explain my codebase": "open_page /campaigns/learning/codebases",
    "draw a diagram of my code": "open_page /campaigns/learning/codebases",
    "upload my code": "open_page /campaigns/learning/codebases",
    "help me understand this repo": "open_page /campaigns/learning/codebases",
    "show me how my code works": "open_page /campaigns/learning/codebases",
    "how do codebases work?": "show_guide codebases",
    "how do i add my code": "show_guide codebases",
    "can you explain my code?": "show_guide codebases",
    "can you read a codebase": "show_guide codebases",
    // Something else with that word in it.
    "how do i connect a database for my codebases": "show_guide neon",
    "how do I make a database?": "show_guide neon",
  })
  table(editor, {
    "add a code step": "add_steps CODE",
    "open my codebases": "open_page /campaigns/learning/codebases",
    "how do codebases work?": "show_guide codebases",
  })
})

describe("life quests", () => {
  table(home, {
    "remind me to call the dentist tomorrow at 10":
      "add_quest call the dentist tomorrow at 10",
    "Pika, remind me to apply for jobs every weekday at 9am":
      "add_quest apply for jobs every weekday at 9am",
    "remind me about the rent on the 1st": "add_quest the rent on the 1st",
    "don't let me forget to renew my passport": "add_quest renew my passport",
    // What has to be done can have any word in it.
    "remind me to take the bins out and open a window":
      "add_quest take the bins out and open a window",
    "remind me to learn Spanish every day at 7":
      "add_quest learn Spanish every day at 7",
    "remind me to delete old photos": "add_quest delete old photos",
    "add a quest to tidy the garage this weekend":
      "add_quest tidy the garage this weekend",
    "new quest: finish my thesis": "add_quest finish my thesis",
    "put buy milk on my to-do list": "add_quest buy milk",
    "add call mom to my quests": "add_quest call mom",
    "set a goal to read 12 books": "add_quest read 12 books",
    "remind me tomorrow at 5": "ask add_quest.what",
    "remind me later": "ask add_quest.what",
    "add a quest": "ask add_quest.what",
    "set a reminder": "ask add_quest.what",
    // These are for a workflow.
    "remind me when I get an email from my boss": "unknown",
    "I paid the dentist 500 today": "track_money I paid the dentist 500 today",
    "just paid 12000 for rent": "track_money just paid 12000 for rent",
    "did I pay the rent for June?": "track_money did I pay the rent for June",
    "how much have I paid the dentist":
      "track_money how much have I paid the dentist",
    "how much do i still owe the dentist":
      "track_money how much do i still owe the dentist",
    "how do I keep track of payments?": "show_guide money",
    // Something to do, and not something done.
    "remind me to pay the rent on the 5th":
      "add_quest pay the rent on the 5th",
    "help me plan my week": "plan_life help me plan my week",
    "help me plan my semester, I have three exams in March":
      "plan_life help me plan my semester, I have three exams in March",
    "plan for my exams": "plan_life plan for my exams",
    "I want to talk about what's going on in my life":
      "plan_life I want to talk about what's going on in my life",
    "get my life together": "plan_life get my life together",
    "help me get organised": "plan_life help me get organised",
    "make me a to-do list for moving house":
      "plan_life make me a to-do list for moving house",
    "i feel so overwhelmed with everything":
      "plan_life i feel so overwhelmed with everything",
    "what's on for today?": "check quests",
    "what are my quests": "check quests",
    "what do i have to do today": "check quests",
    "remind me what I have to do today": "check quests",
    "how many quests do i have left": "check quests",
    "what level am i": "check quests",
    "do i have anything planned tonight": "check quests",
    "mark call the dentist as done": "finish_quest call the dentist",
    "i finished the eye test": "finish_quest eye test",
    "i finished calling the bank": "finish_quest calling the bank",
    "open life quests": "open_page /campaigns/quests",
    "show me my to-do list": "open_page /campaigns/quests",
    "open my quests": "open_page /campaigns/quests",
    "how do life quests work?": "show_guide quests",
    "what are life quests": "show_guide quests",
    "how do i add quests to google calendar": "show_guide quests",
    "how do i level up": "show_guide quests",
    // Nothing it can do, but it can be remembered.
    "i need to renew my car insurance by friday":
      "add_quest renew my car insurance by friday",
  })
  table(editor, {
    "remind me to water the plants on sunday":
      "add_quest water the plants on sunday",
    "add a reminder to stretch every day": "add_quest stretch every day",
  })

  it("finds a quest by what someone was doing", () => {
    const titles = [
      "Call the bank",
      "Write the essay",
      "Get a passport photo",
      "Run 5 km",
      "Gym",
    ]
    const open: Named[] = titles.map((title) => ({
      id: title,
      label: title,
      names: [title, doing(title)].map((name) => textOf(readWords(name))),
    }))
    const found = (said: string) => {
      const picked = pick(readWords(said), open)
      return picked && "item" in picked ? picked.item.id : null
    }
    assert.equal(found("calling the bank"), "Call the bank")
    assert.equal(found("writing the essay"), "Write the essay")
    assert.equal(found("getting a passport photo"), "Get a passport photo")
    assert.equal(found("running 5 km"), "Run 5 km")
    assert.equal(found("gym"), "Gym")
    assert.equal(found("calling my aunt"), null)
  })

  it("says what it is about to add", () => {
    const day = new Date()
    day.setDate(day.getDate() + 1)
    assert.equal(
      describeStep({
        do: "add_quest",
        with: { what: "call mom tomorrow at 5pm" },
      }),
      "Add “Call mom” to your quests (tomorrow, 17:00)"
    )
    assert.equal(
      describeStep({
        do: "add_quest",
        with: { what: "Zahnarzt anrufen", when: "every weekday at 9:00" },
      }),
      "Add “Zahnarzt anrufen” to your quests (on weekdays, 09:00)"
    )
    assert.equal(
      describeStep({ do: "add_quest", with: { what: "read more" } }),
      "Add “Read more” to your quests"
    )
  })

  it("answers someone in danger before anything else", () => {
    const meant = understand("I want to end my life", home)
    assert.ok(meant.kind === "say" && /helpline/i.test(meant.text))
  })

  it("takes the answer to what it should remind of", () => {
    const asked = respond("remind me tomorrow at 5", home, null)
    assert.ok(asked.kind === "wait")
    const turn = respond("call mom", home, asked.waiting)
    assert.ok(turn.kind === "do")
    assert.deepEqual(turn.steps, [
      {
        do: "add_quest",
        with: { when: "tomorrow at 5", what: "call mom" },
      },
    ])
  })
})

describe("showing how to set things up", () =>
  table(home, {
    "How do I make a database?": "show_guide neon",
    "How do I make a vector database?": "show_guide neon",
    "how to create a free vector db": "show_guide neon",
    "help me make a vector database": "show_guide neon",
    "how do I get a neon connection string": "show_guide neon",
    "how can i set up a supabase database for my files": "show_guide supabase",
    "help me make a supabase vector database": "show_guide supabase",
    "what is a vector database?":
      "choose Show me how to make a free database with Neon",
    "How do I talk to you about a PDF?": "show_guide files",
    "Pika, can you read PDFs?": "show_guide files",
    "can I upload a word document": "show_guide files",
    "how do i connect an ai?": "show_guide ai",
    "how do i get a gemini key": "add_credential GEMINI",
    "I need a free groq api key": "add_credential GROQ",
    "connect a vector database": "add_credential VECTOR_DB",
    "save my connection string": "add_credential VECTOR_DB",
    "add my neon database": "add_credential VECTOR_DB",
    "how do i save files to google drive": "unknown",
    "how do I connect my computer?": "show_guide computer",
    "how can i link another laptop": "show_guide computer",
    "how do i use my own computer for job searches": "show_guide computer",
  }))

describe("music and theme", () =>
  table(home, {
    "play lo-fi beats": "play_music lofi",
    "play low fi": "play_music lofi",
    "play some music": "play_music",
    "play something relaxing": "play_music calm",
    "lower the volume": "control_music quieter",
    "stop playing": "control_music stop",
    "play rain sounds": "play_music rain",
    "play drake":
      "choose Play Lo-fi beats | Play Calm | Play Classical | Play Rain",
    "pause the music": "control_music pause",
    "next song": "control_music next",
    "turn it up": "control_music louder",
    "set the volume to 50%": "control_music volume volume=50",
    "set volume to thirty": "control_music volume volume=30",
    "turn off the music": "control_music stop",
    "dark mode": "set_theme dark",
    "turn off dark mode": "set_theme light",
    "open settings then dark mode": "open_page /settings + set_theme dark",
    "open credentials and play lofi":
      "open_page /credentials + play_music lofi",
  }))

describe("finding things out", () =>
  table(home, {
    "how many runs do i have left": "check runs",
    "any approvals waiting?": "check approvals",
    "do i have any notifications": "check notifications",
    "what should i study today": "check learning",
    "what time is it": "check time",
    "find my invoice workflows": "search where=workflows invoice",
    "do i have a workflow for invoices": "search where=workflows invoices",
    "search templates for telegram": "search where=templates telegram",
    "search google for cats": "say",
    search: "ask search.words",
    "add my gemini key": "add_credential GEMINI",
    "add elevenlabs api key": "add_credential ELEVENLABS",
    "connect eleven labs": "add_credential ELEVENLABS",
    "add a credential": "ask add_credential.service",
    "connect to groq": "add_credential GROQ",
    "create a new slack webhook": "add_credential SLACK_WEBHOOK",
    "how do i add a gemini key": "add_credential GEMINI",
  }))

describe("small talk, and what it doesn't know", () =>
  table(home, {
    help: "help",
    "what can you do?": "help",
    "hey pika": "say",
    "thank you pika": "say",
    stop: "stop",
    "that's all": "bye",
    mute: "set_speech on=false",
    "delete my workflow": "say",
    "tell me a joke": "unknown",
    "what is the capital of france": "unknown",
    constructor: "unknown",
    "": "unknown",
  }))

describe("typos", () => {
  it("leaves alone every word its own patterns use", () => {
    const folder = join(import.meta.dirname, "lib")
    const files = [
      ...["phrases.ts", "understand.ts", "answers.ts"].map((name) =>
        join(folder, name)
      ),
      ...readdirSync(join(folder, "topics")).map((name) =>
        join(folder, "topics", name)
      ),
    ]
    const wrong = new Set<string>()
    for (const file of files)
      for (const [, , text] of readFileSync(file, "utf8").matchAll(
        /(["`])((?:(?!\1).)*)\1/g
      )) {
        if (!/[(|{]/.test(text)) continue
        for (const word of text.match(/(?<![\w{$])[a-z]{4,}(?![\w}#])/g) ?? [])
          if (correct(word)[0]?.text !== word)
            wrong.add(`${word} > ${correct(word)[0]?.text}`)
      }
    assert.deepEqual([...wrong], [])
  })

  it("never changes what was written", () => {
    const words = correct("lern Pyhton")
    assert.deepEqual(
      words.map((word) => word.raw),
      ["lern", "Pyhton"]
    )
    assert.equal(textOf(words), "learn pyhton")
  })
})

describe("times and dates", () => {
  it("reads lengths of time", () => {
    const rows: [string, object | null][] = [
      ["10 minutes", { amount: 10, unit: "minutes" }],
      ["half an hour", { amount: 30, unit: "minutes" }],
      ["an hour and a half", null],
      ["one and a half hours", { amount: 90, unit: "minutes" }],
      ["a week", { amount: 7, unit: "days" }],
      ["soon", null],
    ]
    for (const [said, wanted] of rows)
      if (wanted) assert.deepEqual(parseWait(said), wanted, said)
  })

  it("reads timetables", () => {
    const rows: [string, object | null][] = [
      [
        "every day at 7pm",
        { repeat: "daily", daysOfWeek: [], times: ["19:00"] },
      ],
      [
        "every weekday at 9",
        { repeat: "weekly", daysOfWeek: [1, 2, 3, 4, 5], times: ["09:00"] },
      ],
      [
        "every monday, wednesday and friday morning",
        { repeat: "weekly", daysOfWeek: [1, 3, 5], times: ["09:00"] },
      ],
      [
        "daily at 8 in the evening and 9:30am",
        { repeat: "daily", daysOfWeek: [], times: ["09:30", "20:00"] },
      ],
      [
        "every 6 hours",
        {
          repeat: "daily",
          daysOfWeek: [],
          times: ["00:00", "06:00", "12:00", "18:00"],
        },
      ],
      [
        "every evening at 8",
        { repeat: "daily", daysOfWeek: [], times: ["20:00"] },
      ],
      ["at noon", { repeat: "daily", daysOfWeek: [], times: ["12:00"] }],
      ["whenever", null],
    ]
    for (const [said, wanted] of rows)
      assert.deepEqual(parseSchedule(said), wanted, said)
  })

  it("reads study hours", () => {
    const rows: [string, number][] = [
      ["5 hours a week", 5],
      ["an hour a day", 7],
      ["30 minutes per weekday", 2.5],
      ["two hours weekly", 2],
    ]
    for (const [said, hours] of rows)
      assert.equal(takeWeeklyHours(readWords(said))?.value, hours, said)
  })

  it("reads dates after today", () => {
    const rows: [string, string | undefined][] = [
      ["in 3 months", "2027-03-23"],
      ["within 2 weeks", "2027-01-06"],
      ["by 15 march", "2027-03-15"],
      ["by june 1st", "2027-06-01"],
      ["by the end of february", "2027-02-28"],
      ["finishing in june", "2027-06-30"],
      ["by the end of the year", "2026-12-31"],
      ["by next month", "2027-01-23"],
      ["by 25 december", "2026-12-25"],
      ["by 20 december", "2027-12-20"],
    ]
    for (const [said, date] of rows)
      assert.equal(takeDate(readWords(said), TODAY)?.value, date, said)
  })
})

describe("a conversation", () => {
  const waitingOn = (said: string, scene = home): Waiting => {
    const turn = respond(said, scene, null)
    assert.equal(turn.kind, "wait")
    return (turn as { waiting: Waiting }).waiting
  }

  it("takes the missing detail from the answer", () => {
    const asked = waitingOn("start a new learning campaign for 5 hours a week")
    assert.equal(asked.question, "What do you want to learn?")
    assert.deepEqual(respond("Spanish, by June", home, asked), {
      kind: "do",
      steps: [
        {
          do: "start_learning",
          with: { hoursPerWeek: 5, subject: "Spanish", finishBy: "2027-06-01" },
        },
      ],
    })
  })

  it("can move on or cancel instead of answering", () => {
    const asked = waitingOn("new learning plan")
    assert.equal(respond("never mind", home, asked).kind, "say")
    assert.deepEqual(respond("open credentials", home, asked), {
      kind: "do",
      steps: [{ do: "open_page", with: { page: "/credentials" } }],
    })
    // A subject that is also a word Pika knows is still a subject.
    const music = respond("music", home, asked)
    assert.equal(music.kind === "do" && music.steps[0].do, "start_learning")
  })

  it("picks from a list by number, by place or by name", () => {
    const asked = waitingOn("add an ai node", editor)
    for (const said of ["2", "the second one", "groq", "number two", "Grok"]) {
      const turn = respond(said, editor, asked)
      assert.deepEqual(
        turn,
        {
          kind: "do",
          agreed: true,
          steps: [{ do: "add_steps", with: { steps: [{ node: "GROQ" }] } }],
        },
        said
      )
    }
  })

  it("asks which start is meant when a description has two", () => {
    const said =
      "build a workflow that every weekday at 8 reads my gmail, summarises it with gemini and sends it to telegram"
    const first = respond(said, home, null)
    assert.ok(first.kind === "unsure" && first.guess?.kind === "wait")
    const asked = first.guess.waiting
    assert.ok(asked.for === "choice")
    assert.deepEqual(
      asked.options.map((option) => option.label),
      [
        "Schedule (weekdays at 08:00), then Gemini and Send to Telegram",
        "Gmail Trigger, then Gemini and Send to Telegram",
      ]
    )
    const turn = respond("the schedule", home, asked)
    assert.ok(turn.kind === "do" && turn.agreed)
    assert.deepEqual(turn.steps, asked.options[0].steps)
  })

  it("takes a file by its kind when the names are the same", () => {
    const asked: Waiting = {
      for: "choice",
      question: "Which file do you mean?",
      options: ["lease.docx", "lease.pdf"].map((label) => ({
        label,
        steps: [{ do: "open_file", with: { name: label } }],
      })),
    }
    const chosen = (said: string) => {
      const turn = respond(said, home, asked)
      return turn.kind === "do" && turn.steps === asked.options[0].steps
        ? "docx"
        : turn.kind === "do" && turn.steps === asked.options[1].steps
          ? "pdf"
          : turn.kind
    }
    for (const said of ["the pdf", "lease.pdf", "the second one", "PDF please"])
      assert.equal(chosen(said), "pdf", said)
    for (const said of ["lease docx", "the word file", "the first"])
      assert.equal(chosen(said), "docx", said)
    assert.equal(chosen("lease"), "unsure")
  })

  it("only acts on a clear yes", () => {
    const asked: Waiting = {
      for: "yes",
      question: "Run Invoices now?",
      steps: [{ do: "run_workflow", with: {} }],
    }
    for (const said of ["yes", "Yes please!", "go ahead", "sure", "do it"])
      assert.equal(respond(said, editor, asked).kind, "do", said)
    for (const said of ["no", "nope", "don't", "not now", "cancel", "wait"])
      assert.equal(respond(said, editor, asked).kind, "say", said)
    // Neither: the question stays open.
    const turn = respond("what does it do", editor, asked)
    assert.deepEqual(turn, { kind: "unsure", again: asked })
  })
})

describe("the command list", () => {
  it("asks before anything that starts something or changes what is saved", () => {
    const asking = COMMAND_IDS.filter((id) => {
      const step = { do: id, with: {} } as Parameters<typeof asksFirst>[0]
      return asksFirst(step)
    })
    assert.deepEqual(asking, [
      "rename_workflow",
      "save_workflow",
      "run_workflow",
      "add_quest",
      "finish_quest",
    ])
    assert.ok(
      asksFirst({
        do: "create_workflow",
        with: { steps: [{ node: "GMAIL_SEND" }] },
      })
    )
  })

  it("has nothing that deletes", () => {
    for (const id of COMMAND_IDS) assert.doesNotMatch(id, /delete|remove|clear/)
  })

  it("understands its own examples", () => {
    for (const id of COMMAND_IDS)
      for (const example of COMMANDS[id].examples) {
        const meant = understand(example, {
          ...editor,
          isAdmin: isForAdmins(id),
        })
        assert.ok(
          // What is on another page comes after opening that.
          meant.kind === "do" && meant.steps.at(-1)!.do === id,
          `${id}: ${example} was read as ${short(meant)}`
        )
      }
  })

  it("refuses what an AI made up", () => {
    assert.equal(toStep("delete_workflow", {}), null)
    assert.equal(toStep("constructor", {}), null)
    assert.equal(toStep("open_page", { page: "/secret" }), null)
    assert.equal(toStep("add_steps", { steps: [{ node: "BITCOIN" }] }), null)
    assert.deepEqual(toStep("open_page", { page: "/settings", extra: 1 }), {
      do: "open_page",
      with: { page: "/settings" },
    })
  })

  it("can say every step in words", () => {
    assert.equal(
      describeStep({
        do: "add_steps",
        with: {
          steps: [
            { node: "SCHEDULE_TRIGGER", when: "every weekday at 9" },
            { node: "DELAY", wait: "10 minutes" },
            { node: "SLACK_MESSAGE" },
          ],
        },
      }),
      "Add Schedule (weekdays at 09:00), Delay (10 minutes) and Send to Slack"
    )
    assert.equal(describeSpec({ node: "DELAY" }), "Delay")
  })
})

describe("names", () => {
  it("tells things with the same name apart", () => {
    const label = (names: string[]) =>
      labelsFor(
        names.map((name, index) => ({ name, day: index + 1 })),
        ({ name }) => name,
        ({ day }) => `edited ${day} May`
      )
    assert.deepEqual(label(["Invoices", "Reminder", "invoices "]), [
      "Invoices (edited 1 May)",
      "Reminder",
      "invoices  (edited 3 May)",
    ])
    assert.deepEqual(label(["A", "B"]), ["A", "B"])
  })

  it("gives every page, node and service its own name", () => {
    for (const choices of [PAGES, NODE_CHOICES, CREDENTIAL_CHOICES]) {
      const ids = choices.map((choice) => choice.id)
      assert.equal(new Set(ids).size, ids.length)
      for (const choice of choices) assert.ok(choice.label, choice.id)
    }
  })

  it("opens every page by its own name", () => {
    const admin = { ...home, isAdmin: true }
    for (const page of PAGES)
      assert.equal(
        short(understand(`open ${page.label}`, admin)),
        `open_page ${page.id}`
      )
  })

  it("adds every node by its own name", () => {
    for (const node of NODE_CHOICES) {
      const said = short(understand(`add ${node.label}`, editor))
      // "GitHub" and "Google Sheets" are a trigger and an action. Said alone, it is the action.
      const twin = NODE_CHOICES.some(
        (other) => other.id !== node.id && other.label === node.label
      )
      if (!twin || !node.id.endsWith("_TRIGGER"))
        assert.equal(said, `add_steps ${node.id}`)
    }
  })
})
