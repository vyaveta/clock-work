"use client"

import { useEffect, useId, useRef, useState } from "react"
import { Check, Copy, Eraser, RotateCcw, Sparkles } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { ANSWER_LENGTHS, ANSWER_LIMITS, countWords, parseAnswerRequest, type AnswerField, type AnswerLength } from "@/features/career/answer"
import { cn } from "@/lib/utils"
import type { AiChoice } from "../use-ai-choice"
import { AiBar } from "./ai-bar"
import { Counter, FormRow } from "./form-row"

type Result = { answer: string; missing: string[]; trimmed: boolean; maxChars: number | null }
type Problem = { message: string; field?: AnswerField }

/**
 * "Answer a question": paste a question from a job portal, say which job it is for, and the AI answers from the saved
 * career details. The answer can be edited here and copied. Nothing is stored: not the question, not the answer.
 */
export function AnswerPanel({ choice, hasDetails, dirty, onGoToDetails }: {
  choice: AiChoice
  /** Whether any details are saved. */
  hasDetails: boolean
  /** Whether the form has changes that are not saved: answers are written from what is saved. */
  dirty: boolean
  onGoToDetails: () => void
}) {
  const ids = useId()
  const [question, setQuestion] = useState("")
  const [job, setJob] = useState({ company: "", role: "", description: "" })
  const [length, setLength] = useState<AnswerLength>("medium")
  const [maxChars, setMaxChars] = useState("")
  const [instructions, setInstructions] = useState("")
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  // The answer as it is now: the AI's, plus whatever the person changed.
  const [text, setText] = useState("")
  const [copied, setCopied] = useState(false)
  const fields = useRef<Partial<Record<AnswerField, HTMLElement | null>>>({})
  const resultBox = useRef<HTMLElement>(null)

  useEffect(() => {
    if (result) resultBox.current?.scrollIntoView({ block: "nearest", behavior: "smooth" })
  }, [result])
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  const reason = !hasDetails
    ? "Add your details first: the answer is written from them."
    : dirty
      ? "You have changes that are not saved. Save your details first, because answers are written from what is saved."
      : !choice.model
        ? "Choose the AI first."
        : ""

  const clear = () => setProblem((current) => (current ? null : current))

  const write = async () => {
    setProblem(null)
    const body = { question, ...job, length, maxChars, instructions }
    // The same checks as the server's, so most mistakes show at once.
    const checked = parseAnswerRequest(body)
    if ("problem" in checked) {
      setProblem(checked.problem)
      fields.current[checked.problem.field]?.focus()
      return
    }
    setBusy(true)
    choice.remember()
    try {
      const response = await fetch("/api/campaign/career/answer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, provider: choice.provider, model: choice.model, credentialId: choice.credentialId }),
      })
      const reply = await response.json().catch(() => ({})) as { answer?: string; missing?: string[]; trimmed?: boolean; error?: string; field?: AnswerField }
      if (!response.ok) {
        throw Object.assign(
          new Error(reply.error || (response.status === 504 ? "Writing took too long. Try again, or choose a faster model." : "Could not write the answer.")),
          { field: reply.field },
        )
      }
      setResult({ answer: reply.answer ?? "", missing: reply.missing ?? [], trimmed: Boolean(reply.trimmed), maxChars: checked.request.maxChars })
      setText(reply.answer ?? "")
      setCopied(false)
    } catch (caught) {
      const field = (caught as { field?: AnswerField }).field
      setProblem({ message: caught instanceof Error ? caught.message : "Could not write the answer.", field })
      if (field) fields.current[field]?.focus()
    } finally {
      setBusy(false)
    }
  }

  const newQuestion = () => {
    setQuestion("")
    setResult(null)
    setText("")
    setProblem(null)
    fields.current.question?.focus()
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      toast.error("Could not copy. Select the answer and copy it yourself.")
    }
  }

  const words = countWords(text)
  const over = result?.maxChars != null && text.length > result.maxChars
  const here = (field: AnswerField) => (problem?.field === field ? problem.message : "")

  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-xl border bg-card p-5">
        <FormRow
          id={`${ids}-question`}
          label="Question from the job portal"
          error={here("question")}
          aside={<Counter value={question} max={ANSWER_LIMITS.question} />}
        >
          <Textarea
            id={`${ids}-question`}
            ref={(element) => { fields.current.question = element }}
            value={question}
            onChange={(event) => { setQuestion(event.target.value); clear() }}
            onKeyDown={(event) => {
              // Ctrl or Command with Enter writes, as in most chat boxes.
              if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !busy && !reason) {
                event.preventDefault()
                void write()
              }
            }}
            rows={4}
            className="max-h-64 min-h-24 overflow-y-auto leading-6"
            placeholder="What makes you think you are a great fit for this position?"
            aria-invalid={Boolean(here("question"))}
          />
        </FormRow>

        <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
          <div>
            <p className="text-sm font-medium">About the job <span className="font-normal text-muted-foreground">(optional)</span></p>
            <p className="text-xs text-muted-foreground">The answer fits the job much better with it. It stays here while you answer the next question.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormRow id={`${ids}-company`} label="Company" error={here("company")}>
              <Input
                id={`${ids}-company`}
                ref={(element) => { fields.current.company = element }}
                value={job.company}
                onChange={(event) => { setJob((current) => ({ ...current, company: event.target.value })); clear() }}
                placeholder="Acme Pvt Ltd"
                autoComplete="off"
                aria-invalid={Boolean(here("company"))}
              />
            </FormRow>
            <FormRow id={`${ids}-role`} label="Job title" error={here("role")}>
              <Input
                id={`${ids}-role`}
                ref={(element) => { fields.current.role = element }}
                value={job.role}
                onChange={(event) => { setJob((current) => ({ ...current, role: event.target.value })); clear() }}
                placeholder="Frontend developer"
                autoComplete="off"
                aria-invalid={Boolean(here("role"))}
              />
            </FormRow>
          </div>
          <FormRow
            id={`${ids}-description`}
            label="Job description"
            error={here("description")}
            aside={<Counter value={job.description} max={ANSWER_LIMITS.description} />}
          >
            <Textarea
              id={`${ids}-description`}
              ref={(element) => { fields.current.description = element }}
              value={job.description}
              onChange={(event) => { setJob((current) => ({ ...current, description: event.target.value })); clear() }}
              rows={4}
              className="max-h-56 min-h-24 overflow-y-auto leading-6"
              placeholder="Paste the job post here."
              aria-invalid={Boolean(here("description"))}
            />
          </FormRow>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <p id={`${ids}-length`} className="text-sm font-medium">Length</p>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              spacing={0}
              className="w-full"
              value={length}
              onValueChange={(value) => value && setLength(value as AnswerLength)}
              aria-labelledby={`${ids}-length`}
            >
              {(Object.keys(ANSWER_LENGTHS) as AnswerLength[]).map((key) => (
                <ToggleGroupItem key={key} value={key} className="flex-1">{ANSWER_LENGTHS[key].label}</ToggleGroupItem>
              ))}
            </ToggleGroup>
            <p className="text-xs text-muted-foreground">{ANSWER_LENGTHS[length].words}.</p>
          </div>
          <FormRow
            id={`${ids}-maxchars`}
            label="Character limit"
            optional
            error={here("maxChars")}
            hint="Some portals cut answers at 500 or 1,000 characters."
          >
            <Input
              id={`${ids}-maxchars`}
              ref={(element) => { fields.current.maxChars = element }}
              value={maxChars}
              onChange={(event) => { setMaxChars(event.target.value); clear() }}
              inputMode="numeric"
              placeholder="No limit"
              autoComplete="off"
              className="max-w-40"
              aria-invalid={Boolean(here("maxChars"))}
            />
          </FormRow>
        </div>

        <FormRow
          id={`${ids}-instructions`}
          label="Anything the answer should do"
          optional
          error={here("instructions")}
        >
          <Input
            id={`${ids}-instructions`}
            ref={(element) => { fields.current.instructions = element }}
            value={instructions}
            onChange={(event) => { setInstructions(event.target.value); clear() }}
            maxLength={ANSWER_LIMITS.instructions}
            placeholder="Mention my React projects. Keep it formal."
            autoComplete="off"
            aria-invalid={Boolean(here("instructions"))}
          />
        </FormRow>

        <AiBar choice={choice} idPrefix="answer-ai" verb="Written" />

        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" onClick={() => void write()} disabled={busy || Boolean(reason)} aria-describedby={reason ? `${ids}-reason` : undefined}>
            {busy ? <Spinner /> : <Sparkles className="size-4" />}
            {busy ? "Writing…" : "Write answer"}
          </Button>
          <Button type="button" variant="ghost" onClick={newQuestion} disabled={busy || (!question && !result)}>
            <Eraser className="size-4" />New question
          </Button>
          {busy && <p role="status" className="text-sm text-muted-foreground">This can take up to a minute.</p>}
        </div>
        {!busy && reason && (
          <p id={`${ids}-reason`} className="text-sm text-muted-foreground">
            {reason}{" "}
            {(!hasDetails || dirty) && <button type="button" onClick={onGoToDetails} className="text-primary underline underline-offset-4">Go to My details</button>}
          </p>
        )}
        {problem && !problem.field && <p role="alert" className="text-sm text-destructive">{problem.message}</p>}
      </section>

      {(result || busy) && (
        <section ref={resultBox} aria-label="Your answer" className="scroll-mb-6 rounded-xl border bg-card">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3">
            <h2 className="font-medium">Your answer</h2>
            {result && (
              <p aria-live="polite" className={cn("text-xs tabular-nums text-muted-foreground", over && "text-destructive")}>
                {words.toLocaleString("en-US")} {words === 1 ? "word" : "words"} · {text.length.toLocaleString("en-US")}
                {result.maxChars !== null ? ` of ${result.maxChars.toLocaleString("en-US")}` : ""} characters
              </p>
            )}
          </header>
          <div className={cn("space-y-3 p-5", busy && result && "opacity-60")}>
            {!result ? (
              <p role="status" className="text-sm text-muted-foreground">Writing your answer from your details…</p>
            ) : (
              <>
                {result.answer ? (
                  <Textarea
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                    aria-label="Answer"
                    rows={6}
                    className="max-h-96 min-h-32 overflow-y-auto leading-6"
                  />
                ) : (
                  <p className="text-sm">The AI could not answer this from your details.</p>
                )}
                {over && <p role="alert" className="text-xs text-destructive">This is over the {result.maxChars?.toLocaleString("en-US")} character limit. Shorten it before you paste it into the portal.</p>}
                {result.trimmed && <p className="text-xs text-muted-foreground">Shortened to fit {result.maxChars?.toLocaleString("en-US")} characters.</p>}
                {result.missing.length > 0 && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                    <p className="font-medium">Your details do not say:</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-5">
                      {result.missing.map((item) => <li key={item}>{item}</li>)}
                    </ul>
                    <p className="mt-2 text-muted-foreground">
                      {result.answer ? "The answer leaves them out. " : ""}
                      <button type="button" onClick={onGoToDetails} className="text-primary underline underline-offset-4">Add them to your details</button>, then write it again.
                    </p>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  {result.answer && (
                    <Button type="button" variant="outline" onClick={() => void copy()} disabled={!text}>
                      {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                      {copied ? "Copied" : "Copy answer"}
                    </Button>
                  )}
                  <Button type="button" variant="ghost" onClick={() => void write()} disabled={busy || Boolean(reason)}>
                    <RotateCcw className="size-4" />Write again
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Written by AI from your saved details. Read it through, and change anything that is not right, before you send it.
                </p>
              </>
            )}
          </div>
        </section>
      )}
    </div>
  )
}
