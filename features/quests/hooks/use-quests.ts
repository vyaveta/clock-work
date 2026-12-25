"use client"

import { createContext, useContext } from "react"
import type { AiState } from "@/features/documents/components/get-ready"
import type { PikaSetup } from "@/features/pika/hooks/use-pika-setup"
import type { BoardStore } from "../client/board"
import type { QuestsOverview } from "../server/overview"
import type { Board, Quest, QuestDraft } from "../types"
import type { Devices } from "./use-devices"

export const TABS = ["today", "quests", "timeline", "talk", "settings"] as const
export type Tab = (typeof TABS)[number]

/** What the form starts with. */
export type Writing = {
  draft: QuestDraft
  /** The quest that is changed. Left out, it is a new one. */
  quest?: Quest
  /** The message of Pika it was suggested in, and which of its suggestions it is. */
  from?: { message: number; taken: string[] }
  onSaved?: (quest: Quest) => void
}

/** What the parts of the page share. */
export type Quests = {
  board: Board
  /** The person's own day. */
  today: string
  store: BoardStore
  overview: QuestsOverview
  setup: PikaSetup
  ai: AiState
  /** Where reminders can go. */
  devices: Devices
  /** Shows a quest beside the page. */
  open: (id: string) => void
  /** Opens the form. */
  write: (start: Writing) => void
  show: (tab: Tab) => void
  /** Says something to Pika, in the talk. */
  tell: (text: string) => void
  calendar: {
    /** Puts quests into Google Calendar, and asks to connect it first where that is missing. */
    add: (quests: Quest[]) => void
    takeOut: (quest: Quest) => void
    /** How far it is, while it is at it. */
    busy: { done: number; of: number } | null
  }
}

export const QuestsContext = createContext<Quests | null>(null)

export function useQuests() {
  const quests = useContext(QuestsContext)
  if (!quests) throw new Error("useQuests needs a QuestsContext around it")
  return quests
}
