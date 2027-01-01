"use client"

import { useId, useState, type ComponentProps, type ReactNode } from "react"
import {
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  EyeIcon,
  EyeOffIcon,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { masterProblem, strengthOf } from "../lib/entry"
import { LIMITS, MASTER_LENGTH, QUESTIONS } from "../options"

/**
 * For every field a secret can be typed in. Some browsers send the words in a field to a spell checker on the
 * internet, and offer to remember what was typed.
 */
export const PRIVATE = {
  autoComplete: "off",
  autoCorrect: "off",
  autoCapitalize: "off",
  spellCheck: false,
  "data-1p-ignore": true,
  "data-lpignore": "true",
  "data-gramm": "false",
} as const

export function Problem({ children }: { children: ReactNode }) {
  return children ? (
    <p role="alert" className="text-sm text-destructive">
      {children}
    </p>
  ) : null
}

/** A field that hides what is typed until the eye is pressed. */
export function SecretInput({
  label,
  hint,
  shown: startsShown = false,
  className,
  ...props
}: ComponentProps<"input"> & {
  label: string
  hint?: ReactNode
  shown?: boolean
}) {
  const id = useId()
  const [shown, setShown] = useState(startsShown)
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          {...PRIVATE}
          {...props}
          id={id}
          type={shown ? "text" : "password"}
          className={cn("pr-10", shown && "font-mono", className)}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="absolute top-1 right-1 text-muted-foreground"
          aria-label={shown ? "Hide it" : "Show it"}
          aria-pressed={shown}
          onClick={() => setShown(!shown)}
        >
          {shown ? <EyeOffIcon /> : <EyeIcon />}
        </Button>
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

const STRENGTH = ["", "Weak", "Fair", "Good", "Strong"]

/** A new master password, typed twice. `onReady` gets it once it will do, and an empty text until then. */
export function MasterFields({
  onReady,
}: {
  onReady: (password: string) => void
}) {
  const [password, setPassword] = useState("")
  const [again, setAgain] = useState("")
  const problem = password ? masterProblem(password, MASTER_LENGTH) : null
  const differs = again !== "" && again !== password
  const strength = strengthOf(password)
  const change = (one: string, two: string) => {
    setPassword(one)
    setAgain(two)
    onReady(one === two && !masterProblem(one, MASTER_LENGTH) ? one : "")
  }
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <SecretInput
          label="Master password"
          value={password}
          maxLength={LIMITS.master}
          aria-invalid={Boolean(problem)}
          onChange={(event) => change(event.target.value, again)}
          hint="Three or four words that don't belong together are strong, and easy to remember."
        />
        <div className="flex items-center gap-3">
          <div aria-hidden className="flex flex-1 gap-1">
            {[1, 2, 3, 4].map((step) => (
              <span
                key={step}
                className={cn(
                  "h-1 flex-1 rounded-full transition-colors",
                  strength >= step
                    ? strength < 2
                      ? "bg-destructive"
                      : "bg-primary"
                    : "bg-muted"
                )}
              />
            ))}
          </div>
          <span
            aria-live="polite"
            className="w-12 text-right text-xs text-muted-foreground"
          >
            {STRENGTH[strength]}
          </span>
        </div>
        <Problem>{problem}</Problem>
      </div>
      <div className="space-y-1.5">
        <SecretInput
          label="The same again"
          value={again}
          maxLength={LIMITS.master}
          aria-invalid={differs}
          onChange={(event) => change(password, event.target.value)}
        />
        <Problem>{differs && "The two are not the same yet."}</Problem>
      </div>
    </div>
  )
}

const OWN = "own"
type Row = { question: string; isOwn: boolean; answer: string }
export type Chosen = { questions: string[]; answers: string[] }

/** Three questions and their answers. `onReady` gets null until all of them are there. */
export function QuestionsFields({
  onReady,
}: {
  onReady: (chosen: Chosen | null) => void
}) {
  const base = useId()
  const [rows, setRows] = useState<Row[]>(
    QUESTIONS.slice(0, 3).map((question) => ({
      question,
      isOwn: false,
      answer: "",
    }))
  )
  const change = (at: number, patch: Partial<Row>) => {
    const next = rows.map((row, index) =>
      index === at ? { ...row, ...patch } : row
    )
    setRows(next)
    const questions = next.map(({ question }) => question.trim())
    const answers = next.map(({ answer }) => answer)
    onReady(
      questions.every(Boolean) &&
        answers.every((answer) => answer.trim()) &&
        new Set(questions.map((one) => one.toLowerCase())).size === 3
        ? { questions, answers }
        : null
    )
  }
  return (
    <ol className="space-y-4">
      {rows.map(({ question, isOwn, answer }, at) => (
        <li key={at} className="space-y-2 rounded-lg border p-3">
          <Label htmlFor={`${base}-q${at}`}>Question {at + 1}</Label>
          <select
            id={`${base}-q${at}`}
            value={isOwn ? OWN : question}
            onChange={({ target: { value } }) =>
              change(
                at,
                value === OWN
                  ? { isOwn: true, question: "" }
                  : { isOwn: false, question: value }
              )
            }
            className="h-9 w-full min-w-0 rounded-lg border border-input bg-transparent px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30 [&>option]:bg-popover"
          >
            {QUESTIONS.map((one) => (
              <option
                key={one}
                disabled={rows.some(
                  (row, index) => index !== at && row.question === one
                )}
              >
                {one}
              </option>
            ))}
            <option value={OWN}>Write my own question…</option>
          </select>
          {isOwn && (
            <Input
              {...PRIVATE}
              value={question}
              maxLength={LIMITS.question}
              aria-label={`Your own question ${at + 1}`}
              placeholder="Something only you would know"
              onChange={(event) => change(at, { question: event.target.value })}
            />
          )}
          <Input
            {...PRIVATE}
            value={answer}
            maxLength={LIMITS.answer}
            aria-label={`Answer ${at + 1}`}
            placeholder="Your answer"
            onChange={(event) => change(at, { answer: event.target.value })}
          />
        </li>
      ))}
    </ol>
  )
}

export async function copyText(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(`${what} copied`)
  } catch {
    toast.error("Your browser didn't allow copying", {
      description: "Show it, and copy it by hand.",
    })
  }
}

/** The recovery key, the one time it is shown. */
export function RecoveryKey({
  value,
  kept,
  onKept,
}: {
  value: string
  kept: boolean
  onKept: (kept: boolean) => void
}) {
  const download = () => {
    const link = document.createElement("a")
    link.href = URL.createObjectURL(
      new Blob(
        [
          `Secret Keeper recovery key\n\n${value}\n\nIt opens your vault if you forget your master password.\nKeep it where nobody else can find it, and not in the same place as your master password.\n`,
        ],
        { type: "text/plain" }
      )
    )
    link.download = "secret-keeper-recovery-key.txt"
    link.click()
    URL.revokeObjectURL(link.href)
  }
  return (
    <div className="space-y-4">
      <p
        aria-label="Your recovery key"
        className="rounded-lg border bg-muted/50 p-4 text-center font-mono text-base leading-7 tracking-wide break-words"
      >
        {value}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void copyText(value, "Recovery key")}
        >
          <CopyIcon />
          Copy
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={download}>
          <DownloadIcon />
          Save as a file
        </Button>
      </div>
      <label className="flex cursor-pointer items-start gap-2.5 text-sm">
        <input
          type="checkbox"
          checked={kept}
          onChange={(event) => onKept(event.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden
          className="mt-0.5 grid size-4 shrink-0 place-items-center rounded border border-input text-transparent peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50"
        >
          <CheckIcon className="size-3" />
        </span>
        I have put it somewhere safe. It isn&apos;t shown again.
      </label>
    </div>
  )
}
