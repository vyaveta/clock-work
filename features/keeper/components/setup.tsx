"use client"

import { useState } from "react"
import { ArrowLeftIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"
import { createVault } from "../client/api"
import { newRecoveryKey, newVault } from "../lib/crypto"
import { startSession, useTask, type Session } from "../hooks/use-vault"
import {
  MasterFields,
  Problem,
  QuestionsFields,
  RecoveryKey,
  type Chosen,
} from "./fields"

const STEPS = [
  {
    title: "Choose a master password",
    about:
      "It opens your vault, and it never leaves this device. Nobody can look it up or reset it, and that includes us.",
  },
  {
    title: "Three questions, in case you forget it",
    about:
      "All three answers have to be right. Capitals and spaces don't matter. After five wrong tries they have to wait a day, as simple answers are easy to guess: pick some that people around you don't know.",
  },
  {
    title: "Your recovery key",
    about:
      "The last way in, if you forget the password and the answers too. Print it, or keep the file somewhere apart from this computer.",
  },
]

/** Making a vault, in three steps. Nothing is sent before the last one. */
export function Setup({ onOpen }: { onOpen: (session: Session) => void }) {
  const [step, setStep] = useState(0)
  const [password, setPassword] = useState("")
  const [chosen, setChosen] = useState<Chosen | null>(null)
  const [recovery] = useState(newRecoveryKey)
  const [kept, setKept] = useState(false)
  const { busy, problem, run } = useTask()
  const ready = [password !== "", chosen !== null, kept][step]

  const next = () => {
    if (!ready || busy) return
    if (step < 2) return setStep(step + 1)
    void run(async () => {
      const { raw, vault, setup, opened } = await newVault({
        password,
        recovery,
        ...chosen!,
      })
      await createVault(vault, opened, setup)
      onOpen(await startSession(raw, vault, []))
    })
  }

  return (
    <form
      className="mx-auto w-full max-w-xl rounded-xl border bg-card"
      onSubmit={(event) => {
        event.preventDefault()
        next()
      }}
    >
      <div className="space-y-3 border-b p-5">
        <div
          role="progressbar"
          aria-label="Setting up"
          aria-valuemin={1}
          aria-valuemax={3}
          aria-valuenow={step + 1}
          className="flex gap-1.5"
        >
          {STEPS.map(({ title }, at) => (
            <span
              key={title}
              className={cn(
                "h-1 flex-1 rounded-full",
                at <= step ? "bg-primary" : "bg-muted"
              )}
            />
          ))}
        </div>
        <div>
          <h2 className="text-lg font-medium">{STEPS[step].title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {STEPS[step].about}
          </p>
        </div>
      </div>
      {/* All three stay, so going back loses nothing. */}
      <div className="p-5">
        <div hidden={step !== 0}>
          <MasterFields onReady={setPassword} />
        </div>
        <div hidden={step !== 1}>
          <QuestionsFields onReady={setChosen} />
        </div>
        <div hidden={step !== 2}>
          <RecoveryKey value={recovery} kept={kept} onKept={setKept} />
        </div>
        <div className="mt-3">
          <Problem>{problem}</Problem>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 border-t p-4">
        {step > 0 ? (
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => setStep(step - 1)}
          >
            <ArrowLeftIcon />
            Back
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" disabled={!ready || busy}>
          {busy && <Spinner />}
          {step < 2
            ? "Continue"
            : busy
              ? "Making your vault…"
              : "Make my vault"}
        </Button>
      </div>
    </form>
  )
}
