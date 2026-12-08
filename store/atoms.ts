import type { ReactFlowInstance } from "@xyflow/react";
import { atom } from "jotai";
import { atomWithStorage } from "jotai/utils";

export const editorAtom = atom<ReactFlowInstance | null>(null)

/** The open workflow has changes that aren't saved yet. Set by the editor, read by Save and the leave prompt. */
export const editorDirtyAtom = atom(false)

/** The run history panel in the workflow editor, and the run it shows (null: the list of runs). */
export const runHistoryAtom = atom<{ open: boolean; runId: string | null }>({ open: false, runId: null })

/**
 * "Execute workflow" was just clicked. The run takes a moment to appear, so the console keeps
 * looking every second until a run other than `after` (the latest one at the time) shows up.
 */
export const runRequestedAtom = atom<{ workflowId: string; at: number; after: string | null } | null>(null)
