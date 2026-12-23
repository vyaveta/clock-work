/** Things to say, for people who don't know yet what Pika can do. Every one works without an AI. */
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
  { title: "Learning", commands: ["start_learning", "open_learning_plan"] },
  {
    title: "Your files",
    commands: ["open_file", "ask_files", "show_guide"],
  },
  { title: "Getting around", commands: ["open_page", "search", "go_back"] },
  {
    title: "Any page",
    commands: ["look", "press", "fill_in", "open_step", "read_page", "scroll"],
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
  "How many runs do I have left?",
  "Play lo-fi",
]

const BY_PAGE: [RegExp, string[]][] = [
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
      "How do I make a vector database?",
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
export const suggestionsFor = (path: string) =>
  BY_PAGE.find(([page]) => page.test(path))?.[1] ?? ANYWHERE
