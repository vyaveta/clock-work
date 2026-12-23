/**
 * How to set things up, step by step. Pika says these without an AI, tells them to one so that it doesn't have to
 * guess, and the pages where it is done show the same steps. The text is light Markdown: **bold**, `code` and links.
 */

export type GuideId = "neon" | "supabase" | "files" | "ai"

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

/** Where a new vector database is saved. Afterwards the files open. */
export const NEW_DATABASE = "/credentials/new?type=VECTOR_DB&for=files"
export const FILES_PAGE = "/campaigns/learning/files"

const PASTE =
  "Paste it under **Credentials**, as a **Vector database**. Clock Work checks it, and makes what it needs the first time you add a file."

export const GUIDES: Record<GuideId, Guide> = {
  neon: {
    id: "neon",
    title: "Make a free vector database with Neon",
    intro:
      "The files you talk to me about are kept in a database that is yours. Neon gives you one with 1 GB for free, without a card and without an end date.",
    steps: [
      "Open [Neon](https://console.neon.tech/signup) and sign up, for example with your Google account.",
      "Make a project: give it any name and leave the rest as it is.",
      "Press **Connect** on the project's page and copy the connection string. It starts with `postgresql://` and has your password in it.",
    ],
    last: PASTE,
    after:
      "It falls asleep after 5 minutes without use, so the first question can take a few seconds longer. When it is full, adding a file fails, but nothing is charged.",
    say: "The easiest is Neon, which is free and takes about two minutes. Sign up, make a project, press Connect, and copy the connection string. Then paste it under Credentials, as a vector database. The steps are on your screen.",
    open: { label: "Paste the connection URL", href: NEW_DATABASE },
    other: { id: "supabase", label: "Use Supabase instead" },
  },
  supabase: {
    id: "supabase",
    title: "Make a free vector database with Supabase",
    intro:
      "The files you talk to me about are kept in a database that is yours. Supabase's free plan has room for 500 MB, and a project you already have works too.",
    steps: [
      "Open [Supabase](https://supabase.com/dashboard) and make a project. Choose a database password and keep it: you need it in the last step.",
      "When the project is ready, press **Connect** at the top and pick **Session pooler**. The direct connection needs IPv6 on the free plan.",
      "Copy the connection string, and put your database password where it says `[YOUR-PASSWORD]`, without the brackets.",
    ],
    last: PASTE,
    after:
      "Supabase pauses a free project after about a week without use. You start it again from its dashboard, and nothing is lost.",
    say: "In Supabase, make a project and keep its database password. Press Connect, pick the session pooler, and copy the connection string, with your password filled in. Then paste it under Credentials, as a vector database. The steps are on your screen.",
    open: { label: "Paste the connection URL", href: NEW_DATABASE },
    other: { id: "neon", label: "Use Neon instead" },
  },
  files: {
    id: "files",
    title: "Talk to me about a PDF or a Word file",
    intro:
      "Give me a file and I explain it, answer your questions about it, and show you the page each answer comes from.",
    steps: [
      "Connect a vector database, once. It is free and it is yours: the text of your files is kept there.",
      "Connect an AI, like Gemini or Groq. Both have a free tier.",
      "Open **Files** in the Learning campaign and drop a PDF or a Word file there. I read it and start explaining.",
      "Ask me anything about it, by typing or by talking. You can also ask about all your files at once.",
    ],
    after:
      "The file itself stays on your device. Only its text goes to your database, and the parts that matter to the AI you connected. A scan has no text in it, so I can't read those.",
    say: "Connect a vector database once, connect an AI, then open Files in the Learning campaign and drop a PDF or a Word file there. I read it, explain it, and answer your questions about it.",
    open: { label: "Open Files", href: FILES_PAGE },
    other: { id: "neon", label: "Make a database" },
  },
  ai: {
    id: "ai",
    title: "Connect a free AI",
    intro:
      "With an AI connected I can explain your files and answer anything you ask. Google's Gemini has a free tier, and you don't need a card.",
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
