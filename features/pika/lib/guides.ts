/**
 * How to set things up, step by step. Pika says these without an AI, tells them to one so that it doesn't have to
 * guess, and the pages where it is done show the same steps. The text is light Markdown: **bold**, `code` and links.
 */
import { KEEPER_PAGE } from "@/features/keeper/options"
import { CHAT_PAGE, MONEY_PAGE } from "@/features/money/options"
import { QUESTS_PAGE } from "@/features/quests/options"

export type GuideId =
  | "neon"
  | "supabase"
  | "files"
  | "codebases"
  | "quests"
  | "money"
  | "ai"
  | "computer"

export type Guide = {
  id: GuideId
  title: string
  /** What it is for and what it costs. */
  intro: string
  steps: string[]
  /** What to do with it in Clock Work, for people who aren't on that page already. */
  last?: string
  /** Good to know afterwards. */
  after?: string
  /** Said aloud, while the steps are on the screen. */
  say: string
  /** The page where it is finished. */
  open: { label: string; href: string }
  /** Another way to the same thing, or what comes first. */
  other?: { id: GuideId; label: string }
}

/** Where a new database is saved. `for`: what it is for, which opens afterwards. */
export const NEW_DATABASE = "/credentials/new?type=VECTOR_DB"
export const FILES_PAGE = "/campaigns/learning/files"
export const CODEBASES_PAGE = "/campaigns/learning/codebases"

/** The same from the page someone is on: they go back there once it is saved. */
export function newDatabaseFrom(path: string) {
  if (path.startsWith(FILES_PAGE)) return `${NEW_DATABASE}&for=files`
  if (path.startsWith(CODEBASES_PAGE)) return `${NEW_DATABASE}&for=codebases`
  if (path.startsWith(KEEPER_PAGE)) return `${NEW_DATABASE}&for=keeper`
  if (path.startsWith(MONEY_PAGE)) return `${NEW_DATABASE}&for=money`
  if (path.startsWith(QUESTS_PAGE)) return `${NEW_DATABASE}&for=quests`
  return NEW_DATABASE
}

const PASTE =
  "Paste it under **Credentials**, as a **Postgres database**. Clock Work checks it, and makes what it needs the first time you use it."

export const GUIDES: Record<GuideId, Guide> = {
  neon: {
    id: "neon",
    title: "Make a free database with Neon",
    intro:
      "Your life quests, your payments, the files you talk to me about and your codebases are kept in a database that is yours. Neon gives you one with 1 GB for free, without a card and without an end date.",
    steps: [
      "Open [Neon](https://console.neon.tech/signup) and sign up, for example with your Google account.",
      "Make a project: give it any name and leave the rest as it is.",
      "Press **Connect** on the project's page and copy the connection string. It starts with `postgresql://` and has your password in it.",
    ],
    last: PASTE,
    after:
      "It falls asleep after 5 minutes without use, so opening it can take a few seconds. When it is full, nothing more can be added, but nothing is charged either.",
    say: "The easiest is Neon, which is free and takes about two minutes. Sign up, make a project, press Connect, and copy the connection string. Then paste it under Credentials, as a Postgres database. The steps are on your screen.",
    open: { label: "Paste the connection URL", href: NEW_DATABASE },
    other: { id: "supabase", label: "Use Supabase instead" },
  },
  supabase: {
    id: "supabase",
    title: "Make a free database with Supabase",
    intro:
      "Your life quests, your payments, the files you talk to me about and your codebases are kept in a database that is yours. Supabase's free plan has room for 500 MB, and a project you already have works too.",
    steps: [
      "Open [Supabase](https://supabase.com/dashboard) and make a project. Choose a database password and keep it: you need it in the last step.",
      "When the project is ready, press **Connect** at the top and pick **Session pooler**. The direct connection needs IPv6 on the free plan.",
      "Copy the connection string, and put your database password where it says `[YOUR-PASSWORD]`, without the brackets.",
    ],
    last: PASTE,
    after:
      "Supabase pauses a free project after about a week without use. You start it again from its dashboard, and nothing is lost.",
    say: "In Supabase, make a project and keep its database password. Press Connect, pick the session pooler, and copy the connection string, with your password filled in. Then paste it under Credentials, as a Postgres database. The steps are on your screen.",
    open: { label: "Paste the connection URL", href: NEW_DATABASE },
    other: { id: "neon", label: "Use Neon instead" },
  },
  files: {
    id: "files",
    title: "Talk to me about a PDF or a Word file",
    intro:
      "Give me a file and I explain it, answer your questions about it, and show you the page each answer comes from.",
    steps: [
      "Connect a database, once. It is free and it is yours: the text of your files is kept there.",
      "Connect an AI, like Gemini or Groq. Both have a free tier.",
      "Open **Files** in the Learning campaign and drop a PDF or a Word file there. I read it and start explaining.",
      "Ask me anything about it, by typing or by talking. You can also ask about all your files at once.",
    ],
    after:
      "The file itself stays on your device. Only its text goes to your database, and the parts that matter to the AI you connected. A scan has no text in it, so I can't read those.",
    say: "Connect a database once, connect an AI, then open Files in the Learning campaign and drop a PDF or a Word file there. I read it, explain it, and answer your questions about it.",
    open: { label: "Open Files", href: FILES_PAGE },
    other: { id: "neon", label: "Make a database" },
  },
  codebases: {
    id: "codebases",
    title: "See how some code works",
    intro:
      "Give me code or a readme, and I draw how it fits together, explain each part, and answer your questions with the file and the line.",
    steps: [
      "Connect a database, once. It is free and it is yours: your code, and everything I say about it, is kept there.",
      "Open **Codebases** in the Learning campaign and drop a folder or some files there. You can also paste code. A zip file has to be unpacked first.",
      "Look at the map. It is made without an AI, so it costs nothing. Press a box to see what it has to do with the others.",
      "Press **Explain it** to have it in plain words: for a beginner, for a developer, or to prepare for an interview. You see how much that takes before you press it.",
      "Ask me anything about it under **Ask**.",
    ],
    after:
      "Your code is only read, never run. What looks like a password or a key is taken out before anything leaves your computer, and the AI you connected only gets the parts it needs.",
    say: "Connect a free database once, then open Codebases in the Learning campaign and drop a folder or some files there. I draw how it fits together, explain the parts you press on, and answer your questions about it.",
    open: { label: "Open Codebases", href: CODEBASES_PAGE },
    other: { id: "neon", label: "Make a database" },
  },
  quests: {
    id: "quests",
    title: "Turn your life into quests",
    intro:
      "Tell me what is going on, and I make quests from it: small steps with a day. You tick them off for points, and I remind you at the right time.",
    steps: [
      "Connect a database, once. It is free and it is yours: your quests, your points and our talk are kept there.",
      "Open **Life Quests** and tell me what is on your mind. Or write down a quest yourself, like `call mom tomorrow 5pm`.",
      "Look at what I suggest, change what doesn't fit, and add it. Nothing is added before you say so.",
      "Choose the devices that should remind you, if you are signed in on more than one.",
      "Put your quests into Google Calendar, if you use it. They move there when you move them here.",
    ],
    after:
      "To talk with me about it you need an AI. Gemini and Groq both have a free tier. Writing quests yourself works without one.",
    say: "Connect a free database once, then open Life Quests and tell me what is on your mind. I suggest quests with small steps, you tick them off for points, and I remind you on the devices you choose.",
    open: { label: "Open Life Quests", href: QUESTS_PAGE },
    other: { id: "neon", label: "Make a database" },
  },
  money: {
    id: "money",
    title: "Keep track of what you paid",
    intro:
      "Send me the screenshot of a payment and say who it was for. I write down how much, when, and the transaction IDs, so you can show that June's rent was paid, or see what the dentist still gets.",
    steps: [
      "Connect a database, once. It is free and it is yours: your payments, the screenshots and our chat are kept there.",
      "Open **Money** and add who you pay: a fixed amount that you pay off, like the dentist, or something that comes every month, like the rent. Or just tell me, and I suggest it.",
      `Open the [chat](${CHAT_PAGE}) and send the screenshot. Hold the microphone to say who it was for, and let go to send it.`,
      "Look at the card under my answer. It shows what I saved, and you can undo it or change it.",
      "Press a name on the Money page to see every payment, which months are open, and the proof to send.",
    ],
    after:
      "Chatting needs an AI, and not every AI can see pictures. Gemini and Groq both can, on their free plans. Writing payments down yourself works without one.",
    say: "Connect a free database once, then open Money. Send me the screenshot of a payment, hold the microphone and say who it was for. I write down the amount, the time and the transaction IDs, and you see what is paid and what is open.",
    open: { label: "Open Money", href: MONEY_PAGE },
    other: { id: "neon", label: "Make a database" },
  },
  ai: {
    id: "ai",
    title: "Connect a free AI",
    intro:
      "With an AI connected I can plan your life with you, explain your files and your code, and answer anything you ask. Google's Gemini has a free tier, and you don't need a card.",
    steps: [
      "Open [Google AI Studio](https://aistudio.google.com/apikey) and sign in with your Google account.",
      "Press **Create API key** and copy the key.",
    ],
    last: "Paste it under **Credentials**, as **Gemini**. I start using it as soon as it is saved.",
    after:
      "Groq has a free tier too. With both, I switch to the other one by myself when the first runs out for the day.",
    say: "Gemini is the easiest. Sign in to Google AI Studio, press Create API key, copy it, and paste it under Credentials, as Gemini. It has a free tier, and I use it as soon as it is saved.",
    open: {
      label: "Paste the key",
      href: "/credentials/new?type=GEMINI&for=think:gemini",
    },
  },
  computer: {
    id: "computer",
    title: "Let your own computer search for jobs",
    intro:
      "Internshala and Shine are searched with a real browser. It runs on your own computer, for your own searches and nobody else's, and it is free.",
    steps: [
      "Get [Node.js](https://nodejs.org/en/download) on that computer, if it isn't there yet.",
      "Open **Settings**, go to **Your computers** and press **Connect my computer**.",
      "Copy the command you see there. Paste it into PowerShell on Windows, or into Terminal on a Mac, and press Enter.",
      "Leave that window open while you want your computer to search.",
    ],
    after:
      "The first time it downloads a browser of about 320 MB. Without a computer, your job searches still run and leave those two boards out. The Browser page needs one too.",
    say: "Open Settings, go to Your computers, and press Connect my computer. You get a command to paste into PowerShell or Terminal. Then leave that window open while you want your computer to search. The steps are on your screen.",
    open: { label: "Open Your computers", href: "/settings/computers" },
  },
}

/** A guide as plain lines, for an AI to explain from. */
export const guideText = ({ title, intro, steps, last, after }: Guide) =>
  [
    `${title}. ${intro}`,
    ...[...steps, ...(last ? [last] : [])].map(
      (step, index) => `${index + 1}. ${step}`
    ),
    ...(after ? [after] : []),
  ].join("\n")
