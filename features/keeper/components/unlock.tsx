"use client"

import { useEffect, useState, type ReactNode } from "react"
import {
  ArrowLeftIcon,
  ChevronRightIcon,
  CircleHelpIcon,
  KeySquareIcon,
  LockKeyholeIcon,
  Trash2Icon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { LIMITS } from "../options"
import * as api from "../client/api"
import {
  lockWithMaster,
  openWithMaster,
  openWithQuestions,
  openWithRecovery,
  proofOfKey,
  type RawKey,
} from "../lib/crypto"
import { startSession, useTask, type Session } from "../hooks/use-vault"
import type { LockedEntry, Vault } from "../types"
import { Erase } from "./erase"
import { MasterFields, PRIVATE, Problem, SecretInput } from "./fields"

type Way = "password" | "forgot" | "questions" | "recovery" | "erase"

function Frame({
  title,
  about,
  onBack,
  children,
}: {
  title: string
  about: ReactNode
  onBack?: () => void
  children: ReactNode
}) {
  return (
    <section className="mx-auto w-full max-w-md space-y-5 rounded-xl border bg-card p-5 sm:p-6">
      {onBack && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-2 text-muted-foreground"
          onClick={onBack}
        >
          <ArrowLeftIcon />
          Back
        </Button>
      )}
      <div>
        <h2 className="text-lg font-medium">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{about}</p>
      </div>
      {children}
    </section>
  )
}

/** The three questions, with the answers that were given at the set-up. */
function Questions({
  vault,
  onRaw,
}: {
  vault: Vault
  onRaw: (raw: RawKey) => void
}) {
  const [asked, setAsked] =
    useState<Awaited<ReturnType<typeof api.askQuestions>>>()
  const [answers, setAnswers] = useState(["", "", ""])
  const { busy, problem, setProblem, run } = useTask()
  const id = vault.locks.questions.id
  useEffect(() => {
    let isHere = true
    api.askQuestions(id).then(
      (found) => isHere && setAsked(found),
      (error) => isHere && setProblem(api.messageOf(error))
    )
    return () => {
      isHere = false
    }
  }, [id, setProblem])

  if (!asked)
    return problem ? (
      <Problem>{problem}</Problem>
    ) : (
      <div role="status" aria-label="Loading" className="space-y-3">
        {[1, 2, 3].map((row) => (
          <Skeleton key={row} className="h-14" />
        ))}
      </div>
    )
  if (asked.wait)
    return (
      <p className="rounded-lg border bg-muted/50 p-3 text-sm">
        There were too many wrong answers. You can try again {asked.wait}. Your
        master password and your recovery key work right away.
      </p>
    )
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        void run(async () => {
          const raw = await openWithQuestions(vault, asked, answers, (proof) =>
            api.answerQuestions(id, proof)
          )
          if (!raw)
            throw new Error(
              "The answers are right, but the vault doesn't open with them. Use your recovery key."
            )
          onRaw(raw)
        })
      }}
    >
      {asked.questions.map((question, at) => (
        <div key={question} className="space-y-1.5">
          <Label htmlFor={`keeper-answer-${at}`} className="leading-normal">
            {question}
          </Label>
          <Input
            {...PRIVATE}
            id={`keeper-answer-${at}`}
            value={answers[at]}
            maxLength={LIMITS.answer}
            onChange={(event) =>
              setAnswers(
                answers.map((answer, index) =>
                  index === at ? event.target.value : answer
                )
              )
            }
          />
        </div>
      ))}
      <Problem>{problem}</Problem>
      <Button
        type="submit"
        className="w-full"
        disabled={busy || answers.some((answer) => !answer.trim())}
      >
        {busy && <Spinner />}
        Check my answers
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        {asked.left === 1 ? "1 try" : `${asked.left} tries`} left before you
        have to wait.
      </p>
    </form>
  )
}

/** Opening a vault: with the password, or with one of the two ways back in. */
export function Unlock({
  vault,
  entries,
  onOpen,
  onErased,
}: {
  vault: Vault
  entries: LockedEntry[]
  onOpen: (session: Session) => void
  onErased: () => void
}) {
  const [way, setWay] = useState<Way>("password")
  const [password, setPassword] = useState("")
  const [recovery, setRecovery] = useState("")
  /** Opened without the password, which has to be a new one now. */
  const [raw, setRaw] = useState<RawKey | null>(null)
  const [next, setNext] = useState("")
  const { busy, problem, setProblem, run } = useTask()
  const go = (to: Way) => {
    setProblem("")
    setWay(to)
  }

  if (raw)
    return (
      <Frame
        title="You're in. Choose a new master password"
        about="The old one stops working. Everything you kept is still there."
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (!next) return
            void run(async () => {
              const master = await lockWithMaster(raw, vault.id, next)
              await api.relock({
                vault: vault.id,
                opened: await proofOfKey(raw),
                locks: { master },
              })
              onOpen(
                await startSession(
                  raw,
                  { ...vault, locks: { ...vault.locks, master } },
                  entries
                )
              )
            })
          }}
        >
          <MasterFields onReady={setNext} />
          <Problem>{problem}</Problem>
          <Button type="submit" className="w-full" disabled={!next || busy}>
            {busy && <Spinner />}
            Save and open my vault
          </Button>
        </form>
      </Frame>
    )

  switch (way) {
    case "password":
      return (
        <Frame
          title="Your vault is locked"
          about={`${entries.length === 1 ? "1 thing is" : `${entries.length} things are`} in it. Only your master password opens it.`}
        >
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault()
              void run(async () => {
                const found = await openWithMaster(vault, password)
                if (!found) throw new Error("That is not your master password.")
                onOpen(await startSession(found, vault, entries))
              })
            }}
          >
            <SecretInput
              label="Master password"
              autoFocus
              value={password}
              maxLength={LIMITS.master}
              onChange={(event) => setPassword(event.target.value)}
            />
            <Problem>{problem}</Problem>
            <Button
              type="submit"
              className="w-full"
              disabled={!password || busy}
            >
              {busy ? <Spinner /> : <LockKeyholeIcon />}
              {busy ? "Opening…" : "Open"}
            </Button>
            <Button
              type="button"
              variant="link"
              className="w-full"
              onClick={() => go("forgot")}
            >
              I forgot my master password
            </Button>
          </form>
        </Frame>
      )
    case "forgot":
      return (
        <Frame
          title="Another way in"
          about="Use whichever you still have. You choose a new master password afterwards."
          onBack={() => go("password")}
        >
          <ul className="divide-y rounded-lg border">
            {(
              [
                [
                  "questions",
                  CircleHelpIcon,
                  "Answer my three questions",
                  "All three have to be right.",
                ],
                [
                  "recovery",
                  KeySquareIcon,
                  "Use my recovery key",
                  "The eight groups of letters from when you started.",
                ],
                [
                  "erase",
                  Trash2Icon,
                  "I have none of these",
                  "Delete everything, and start with an empty vault.",
                ],
              ] as const
            ).map(([to, Icon, title, about]) => (
              <li key={to}>
                <button
                  type="button"
                  onClick={() => go(to)}
                  className="flex w-full items-center gap-3 p-3 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <Icon
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{title}</span>
                    <span className="block text-xs text-muted-foreground">
                      {about}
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
        </Frame>
      )
    case "questions":
      return (
        <Frame
          title="Your three questions"
          about="Capitals, spaces and full stops don't matter."
          onBack={() => go("forgot")}
        >
          <Questions vault={vault} onRaw={setRaw} />
        </Frame>
      )
    case "recovery":
      return (
        <Frame
          title="Your recovery key"
          about="With or without the dashes."
          onBack={() => go("forgot")}
        >
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault()
              void run(async () => {
                const found = await openWithRecovery(vault, recovery)
                if (!found)
                  throw new Error(
                    "That key doesn't open this vault. Check every group."
                  )
                setRaw(found)
              })
            }}
          >
            <SecretInput
              label="Recovery key"
              shown
              value={recovery}
              maxLength={80}
              onChange={(event) => setRecovery(event.target.value)}
            />
            <Problem>{problem}</Problem>
            <Button
              type="submit"
              className="w-full"
              disabled={!recovery.trim() || busy}
            >
              {busy && <Spinner />}
              Continue
            </Button>
          </form>
        </Frame>
      )
    case "erase":
      return (
        <Frame
          title="Start again with an empty vault"
          about="Without the password, the answers or the key, nobody can open what is in there."
          onBack={() => go("forgot")}
        >
          <Erase onErased={onErased} />
        </Frame>
      )
  }
}
