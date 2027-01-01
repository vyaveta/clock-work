/** Things to say, for people who don't know yet what Pika can do. Every one works without an AI. */
import { languageOf } from "@/features/languages/lib/catalog"
import type { CommandId } from "./commands"

/** Everything Pika can do, by what it is about. */
export const ABILITIES: { title: string; commands: CommandId[] }[] = [
  {
    title: "Workflows",
    commands: [
      "create_workflow",
      "open_workflow",
      "add_steps",
      "connect_steps",
      "save_workflow",
      "run_workflow",
      "rename_workflow",
    ],
  },
  {
    title: "Learning",
    commands: ["start_learning", "open_learning_plan", "open_language"],
  },
  {
    title: "Your life",
    commands: ["plan_life", "add_quest", "finish_quest", "track_money"],
  },
  {
    title: "Your files",
    commands: ["open_file", "ask_files", "show_guide"],
  },
  { title: "Getting around", commands: ["open_page", "search", "go_back"] },
  {
    title: "Any page",
    commands: ["look", "press", "fill_in", "open_step", "read_page", "scroll"],
  },
  {
    title: "Websites",
    commands: ["find_products", "search_web", "open_site", "use_browser"],
  },
  { title: "Your account", commands: ["check", "add_credential"] },
  {
    title: "Music, looks and voice",
    commands: ["play_music", "control_music", "set_theme", "set_speech"],
  },
]

const ANYWHERE = [
  "Create a workflow called Daily jobs with a schedule, job search and Gmail",
  "Start learning Spanish, 5 hours a week",
  "Remind me to call the dentist tomorrow at 10",
  "Play lo-fi",
]

const BY_PAGE: [RegExp, string[]][] = [
  [
    /^\/campaigns\/money/,
    [
      "I paid the dentist 500 today",
      "Did I pay the rent for last month?",
      "How much do I still owe the dentist?",
      "How do I keep track of payments?",
    ],
  ],
  [
    /^\/campaigns\/quests/,
    [
      "What's on for today?",
      "Remind me to call the dentist tomorrow at 10",
      "Help me plan my week",
      "How do life quests work?",
    ],
  ],
  [
    /^\/campaigns\/learning\/codebases/,
    [
      "How do codebases work?",
      "How do I make a database?",
      "How do I connect an AI?",
      "Open my files",
    ],
  ],
  [
    /^\/campaigns\/learning\/files\/./,
    [
      "Explain this file",
      "What are the key points of this file?",
      "Quiz me on this file",
      "Open my files",
    ],
  ],
  [
    /^\/campaigns\/learning\/files/,
    [
      "How do I talk to you about a PDF?",
      "How do I make a database?",
      "How many files can I add?",
      "How do I connect an AI?",
    ],
  ],
  [
    /^\/workflows\/./,
    [
      "Add a 10 minute delay, then Gmail",
      "Add a schedule every weekday at 9",
      "Save this workflow",
      "Run this workflow",
    ],
  ],
  [
    /^\/workflows/,
    [
      "Create a workflow called Daily jobs with a schedule, job search and Gmail",
      "Open my last workflow",
      "Search templates for Telegram",
      "How many runs do I have left?",
    ],
  ],
  [
    /^\/campaigns\/learning\/languages/,
    [
      "Teach me Mandarin",
      "Let's talk in Spanish",
      "What should I study next?",
      "Play lo-fi",
    ],
  ],
  [
    /^\/campaigns\/learning/,
    [
      "What should I study next?",
      "Start learning Python, 5 hours a week",
      "How do I talk to you about a PDF?",
      "Play lo-fi",
    ],
  ],
  [
    /^\/credentials/,
    [
      "Add my Gemini key",
      "Connect Telegram",
      "How many credentials do I have?",
      "Open my workflows",
    ],
  ],
  [
    /^\/admin/,
    [
      "Push a notification to all users",
      "What can I do here?",
      "Open payments",
      "Open feedback",
    ],
  ],
  [
    /^\/browser/,
    [
      "Find a football shirt under ₹1,000 on decathlon.in",
      "Open decathlon.in",
      "Open the cheapest one",
      "What can I do on this page?",
    ],
  ],
  [
    /^\/settings/,
    [
      "Make the text size large",
      "Turn on dark mode",
      "Turn off the minimap",
      "What can I do here?",
    ],
  ],
]

/** A few that fit the page someone is on. */
export function suggestionsFor(path: string) {
  const [, id = ""] =
    /^\/campaigns\/learning\/languages\/([^/]+)/.exec(path) ?? []
  const language = languageOf(id)?.name
  if (language)
    return [
      `Let's talk in ${language}`,
      `Quiz me on my ${language} words`,
      "What should I study next?",
      "Play lo-fi",
    ]
  return BY_PAGE.find(([page]) => page.test(path))?.[1] ?? ANYWHERE
}
