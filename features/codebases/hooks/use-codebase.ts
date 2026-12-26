"use client"

import { createContext, useContext } from "react"
import type { AiState } from "@/features/documents/components/get-ready"
import type { ProviderId } from "@/features/learning/types"
import type { Graph } from "../lib/graph"
import type { Drawn, Overview } from "../lib/overview"
import type { Part } from "../lib/parts"
import type { Ref, RefFinder } from "../lib/refs"
import type { Picked } from "../lib/targets"
import type { Level, Note } from "../types"
import type { useExplaining } from "./use-explaining"

export const VIEWS = ["overview", "requests", "tables"] as const
export type View = (typeof VIEWS)[number]

/** What everything on the page of a codebase shares. */
export type OpenCodebase = {
  id: string
  name: string
  graph: Graph
  notes: Note[]
  /** What an AI says about the whole, for this level. */
  overview: Overview | null
  /** What it drew from a readme. The boxes are the same for every level. */
  drawn: Drawn | null
  level: Level
  setLevel: (level: Level) => void
  ai: AiState
  /** The AI that would be asked first. */
  speaker: { name: string; provider: ProviderId } | null
  explaining: ReturnType<typeof useExplaining>
  view: View
  /** There is something in it that can be mapped. With only a readme, there isn't. */
  hasCode: boolean
  /** The box that is looked into. "" is the whole codebase. */
  within: string
  /** The boxes that are drawn. */
  parts: Part[]
  picked: Picked | null
  pick: (picked: Picked | null) => void
  lookInside: (id: string) => void
  showRequest: (name: string) => void
  showTable: (name: string) => void
  /** What a box is called. */
  nameOf: (id: string) => string
  /** Finds the places in the code that a text names. */
  find: RefFinder
  openCode: (place: Ref) => void
  /** Lets the person add what is missing, or a newer version. */
  update: () => void
}

export const CodebaseContext = createContext<OpenCodebase | null>(null)

export function useCodebase(): OpenCodebase {
  const open = useContext(CodebaseContext)
  if (!open) throw new Error("This belongs on the page of a codebase.")
  return open
}
