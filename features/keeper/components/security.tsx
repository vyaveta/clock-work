"use client"

import { useState, type ReactNode } from "react"
import { ArrowLeftIcon, ChevronRightIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"
import { LIMITS } from "../options"
import { relock } from "../client/api"
import {
  lockWithMaster,
  lockWithQuestions,
  lockWithRecovery,
  newRecoveryKey,
  openWithMaster,
  proofOfKey,
  type RawKey,
} from "../lib/crypto"
import { useTask } from "../hooks/use-vault"
import type { Locks, QuestionsSetup, Vault } from "../types"
import { Erase } from "./erase"
import {
  MasterFields,
  Problem,
  QuestionsFields,
  RecoveryKey,
  SecretInput,
  type Chosen,
} from "./fields"

type Part = "master" | "questions" | "recovery" | "erase"
const PARTS: Record<Part, { title: string; about: string }> = {
  master: {
    title: "Change the master password",
    about: "The old one stops working at once.",
  },
  questions: {
    title: "Change the three questions",
    about: "The old answers stop working at once.",
  },
  recovery: {
    title: "Make a new recovery key",
    about: "The old key stops working at once.",
  },
  erase: {
    title: "Delete the vault",
    about: "Everything in it, for good.",
  },
}

/** Changing a lock. Each one asks for the master password again: the vault may have been left open. */
function Change({
  part,
  vault,
  onDone,
}: {
  part: Exclude<Part, "erase">
  vault: Vault
  onDone: (locks: Partial<Locks>) => void
}) {
  const [now, setNow] = useState("")
  const [next, setNext] = useState("")
  const [chosen, setChosen] = useState<Chosen | null>(null)
  const [recovery] = useState(newRecoveryKey)
  const [kept, setKept] = useState(false)
  const { busy, problem, run } = useTask()
  const ready = {
    master: next !== "",
    questions: chosen !== null,
    recovery: kept,
  }[part]

  const locked = async (
    raw: RawKey
  ): Promise<{ locks: Partial<Locks>; setup?: QuestionsSetup }> => {
    if (part === "master")
      return { locks: { master: await lockWithMaster(raw, vault.id, next) } }
    if (part === "recovery")
      return {
        locks: { recovery: await lockWithRecovery(raw, vault.id, recovery) },
      }
    const { questions, answers } = chosen!
    const made = await lockWithQuestions(raw, vault.id, questions, answers)
    return { locks: { questions: made.lock }, setup: made.setup }
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (!ready || !now) return
        void run(async () => {
          const raw = await openWithMaster(vault, now)
          if (!raw) throw new Error("That is not your master password.")
          const { locks, setup } = await locked(raw)
          await relock({
            vault: vault.id,
            opened: await proofOfKey(raw),
            locks,
            setup,
          })
          raw.fill(0)
          onDone(locks)
        })
      }}
    >
      <SecretInput
        label="Your master password now"
        value={now}
        maxLength={LIMITS.master}
        onChange={(event) => setNow(event.target.value)}
      />
      {part === "master" && <MasterFields onReady={setNext} />}
      {part === "questions" && <QuestionsFields onReady={setChosen} />}
      {part === "recovery" && (
        <RecoveryKey value={recovery} kept={kept} onKept={setKept} />
      )}
      <Problem>{problem}</Problem>
      <Button
        type="submit"
        className="w-full"
        disabled={!ready || !now || busy}
      >
        {busy && <Spinner />}
        Save
      </Button>
    </form>
  )
}

export function Security({
  vault,
  open,
  onOpenChange,
  onChanged,
  onErased,
}: {
  vault: Vault
  open: boolean
  onOpenChange: (open: boolean) => void
  onChanged: (locks: Partial<Locks>) => void
  onErased: () => void
}) {
  const [part, setPart] = useState<Part | null>(null)
  const close = (next: boolean) => {
    if (!next) setPart(null)
    onOpenChange(next)
  }
  let content: ReactNode
  if (part === "erase") content = <Erase onErased={onErased} />
  else if (part)
    content = (
      <Change
        part={part}
        vault={vault}
        onDone={(locks) => {
          onChanged(locks)
          toast.success(
            "Changed. The old one doesn't open your vault any more."
          )
          close(false)
        }}
      />
    )
  else
    content = (
      <ul className="divide-y rounded-lg border">
        {(Object.keys(PARTS) as Part[]).map((one) => (
          <li key={one}>
            <button
              type="button"
              onClick={() => setPart(one)}
              className="flex w-full items-center gap-3 p-3 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{PARTS[one].title}</span>
                <span className="block text-xs text-muted-foreground">
                  {PARTS[one].about}
                </span>
              </span>
              <ChevronRightIcon
                aria-hidden
                className="size-4 text-muted-foreground"
              />
            </button>
          </li>
        ))}
      </ul>
    )
  return (
    <Dialog open={open} onOpenChange={close}>
      {/* It is drawn outside the page, so it has to say by itself that nobody may look. */}
      <DialogContent
        data-sentry-block
        data-pika="secret"
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
      >
        <DialogHeader>
          {part && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="-ml-2 w-fit text-muted-foreground"
              onClick={() => setPart(null)}
            >
              <ArrowLeftIcon />
              Back
            </Button>
          )}
          <DialogTitle>{part ? PARTS[part].title : "Security"}</DialogTitle>
          <DialogDescription>
            {part
              ? PARTS[part].about
              : "The ways into your vault. Changing one leaves the others as they are."}
          </DialogDescription>
        </DialogHeader>
        {content}
      </DialogContent>
    </Dialog>
  )
}
