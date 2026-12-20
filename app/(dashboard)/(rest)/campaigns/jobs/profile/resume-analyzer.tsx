"use client"

import { useEffect, useRef, useState } from "react"
import { ScanText } from "lucide-react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { describeFound } from "@/features/career/form"
import { careerIsEmpty, cleanCareer, mergeCareer, type CareerProfile } from "@/features/career/profile"
import { ResumeUpload } from "../resume-upload"
import type { AiChoice } from "../use-ai-choice"
import { AiBar } from "./ai-bar"

/**
 * "Read my resume": the AI reads the uploaded PDF and the form is filled from it. Nothing is saved here. When the form
 * already holds details, the person decides how the two are combined.
 */
export function ResumeAnalyzer({ resume, choice, current, onFill }: {
  resume?: { fileName: string; sizeBytes: number; updatedAt: string }
  choice: AiChoice
  /** What the form holds now, cleaned. */
  current: CareerProfile
  /** The new contents for the form, and a few words on what was found. */
  onFill: (career: CareerProfile, message: string) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  // What the resume gave, while the person chooses how to combine it with what they have.
  const [found, setFound] = useState<CareerProfile | null>(null)
  // The form can change while the AI reads (up to a minute): what counts is what it holds when the answer arrives.
  const latest = useRef(current)
  useEffect(() => {
    latest.current = current
  })

  const read = async () => {
    setError("")
    setBusy(true)
    choice.remember()
    try {
      const response = await fetch("/api/campaign/career/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: choice.provider, model: choice.model, credentialId: choice.credentialId }),
      })
      const result = await response.json().catch(() => ({})) as { career?: unknown; error?: string }
      if (!response.ok || !result.career) {
        throw new Error(result.error || (response.status === 504 ? "Reading took too long. Try again, or choose a faster model." : "Could not read your resume."))
      }
      const career = cleanCareer(result.career).career
      if (careerIsEmpty(latest.current)) onFill(career, `Read your resume: ${describeFound(career) || "your basic details"}.`)
      else setFound(career)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not read your resume.")
    } finally {
      setBusy(false)
    }
  }

  const combine = (mode: "resume" | "mine") => {
    if (!found) return
    const merged = mergeCareer(latest.current, found, mode)
    onFill(merged, mode === "resume"
      ? `Used your resume where it had details: ${describeFound(found) || "your basic details"}.`
      : "Kept your details and added what your resume had that you did not.")
    setFound(null)
  }

  const blocked = !resume ? "Upload your resume first." : !choice.model ? "Choose the AI first." : ""

  return (
    <section className="rounded-xl border bg-card p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted"><ScanText className="size-4 text-muted-foreground" /></span>
        <div className="min-w-0">
          <h2 className="font-medium">Fill it in from your resume</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            The AI reads your resume and fills in the form below, so you only fix what it got wrong. Nothing is saved until you press Save.
          </p>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        <ResumeUpload existing={resume} />
        <AiBar choice={choice} idPrefix="resume-ai" verb="Read" />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" onClick={() => void read()} disabled={busy || Boolean(blocked)} aria-describedby={blocked ? "resume-blocked" : undefined}>
            {busy ? <Spinner /> : <ScanText className="size-4" />}
            {busy ? "Reading your resume…" : "Read my resume"}
          </Button>
          {busy && <p role="status" className="text-sm text-muted-foreground">This can take up to a minute.</p>}
          {!busy && blocked && <p id="resume-blocked" className="text-sm text-muted-foreground">{blocked}</p>}
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>

      <AlertDialog open={found !== null} onOpenChange={(next) => !next && setFound(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>You already have details here</AlertDialogTitle>
            <AlertDialogDescription>
              Your resume gave {found ? describeFound(found) || "your basic details" : ""}. How should that be combined with what is in the form now?
              You can undo it afterwards, and nothing is saved until you press Save.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="outline" onClick={() => combine("mine")}>Keep mine, add what is missing</AlertDialogAction>
            <AlertDialogAction onClick={() => combine("resume")}>Use the resume&apos;s version</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
