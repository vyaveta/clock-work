/**
 * Asks the workflow owner's own computer for what needs a real browser (documentation/MY_COMPUTER.md). Without one,
 * the step still finishes with the other sources and says why these are missing; a run nobody is watching waits for
 * a computer that is off first.
 */
import { runOnComputer, type Answer, type OnComputer, type Patience } from "@/features/computers/server/run";
import { boardNames } from "./catalog";
import type { SourceOutcome } from "./merge";
import type { ReadOutput, SearchInput } from "./worker-contract";

/** Why a source was not searched. Read by the workflow's owner, so "your computer" is theirs. */
function reason(source: SearchInput["sources"][number], { why, message }: Extract<Answer<"job-search">, { ok: false }>) {
  const name = boardNames[source];
  if (why === "none") return `${name} is searched on your own computer, and none is connected. Connect it in Settings, under Your computers`;
  if (why === "off") return `${name} was not searched: your computer is off`;
  if (why === "late") return `${name} was not searched: your computer did not come back in time`;
  return `${name} was not searched${message ? `: ${message}` : ""}`;
}

export type ComputerSearch = {
  outcomes: SourceOutcome[];
  /** The computer that searched. Empty when none did. */
  computer: string;
  /** Why the owner could not be told that their computer is off, if so. */
  note: string;
};

/** The sources read with a browser, searched on the owner's computer. */
export async function searchOnComputer(on: OnComputer, input: SearchInput, patience?: Patience): Promise<ComputerSearch> {
  const answer = await runOnComputer(on, "job-search", input, patience);
  if (answer.ok) return { outcomes: answer.result.outcomes, computer: answer.computer, note: answer.note };
  return {
    outcomes: input.sources.map((source) => ({ source, jobs: [], error: reason(source, answer) })),
    computer: "",
    note: answer.note,
  };
}

/** Reads listing pages on the owner's computer. Nothing when it doesn't answer: a later run tries again. */
export async function readOnComputer(on: OnComputer, urls: string[]): Promise<ReadOutput | undefined> {
  const answer = await runOnComputer(on, "job-pages", { urls });
  return answer.ok ? answer.result : undefined;
}
