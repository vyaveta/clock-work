"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { IdCard, MessageSquareText, Save } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { checkForm, fromForm, isDirty, toForm } from "@/features/career/form"
import { careerIsEmpty, keySkillsOf, type CareerProblem, type CareerProfile } from "@/features/career/profile"
import type { CampaignCredential } from "@/features/campaigns/types"
import { useAiChoice } from "../use-ai-choice"
import { AnswerPanel } from "./answer-panel"
import { DetailsEditor } from "./details-editor"
import { ResumeAnalyzer } from "./resume-analyzer"

type Tab = "answer" | "details"

/** The page: two tabs that share one form, one AI choice and what is saved. Both stay mounted, so nothing typed is lost by switching. */
export function CareerWorkspace({ userId, saved: initial, resume, credentials, profilePublic, start }: {
  userId: string
  saved: CareerProfile
  resume?: { fileName: string; sizeBytes: number; updatedAt: string }
  credentials: CampaignCredential[]
  profilePublic: boolean
  start: Tab
}) {
  const router = useRouter()
  const choice = useAiChoice(credentials)
  const [tab, setTab] = useState<Tab>(start)
  // What is stored, as the server cleaned it. Only this page changes it, so it is read once.
  const [saved, setSaved] = useState(initial)
  const [form, setForm] = useState(() => toForm(initial, true))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState("")

  const dirty = useMemo(() => isDirty(form, saved), [form, saved])
  const current = useMemo(() => checkForm(form).career, [form])
  const hasDetails = !careerIsEmpty(saved)

  // The AI can answer after the form has changed; what counts for an undo is the form as it is then.
  const latestForm = useRef(form)
  useEffect(() => {
    latestForm.current = form
  })

  // Leaving or reloading with changes that are not saved asks first.
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  /** A field or a whole list was changed: its problem no longer applies. */
  const clearError = (field: string) => {
    setSaveError("")
    setErrors((existing) => {
      const keys = Object.keys(existing).filter((key) => key === field || key.startsWith(`${field}.`))
      if (!keys.length) return existing
      const rest = { ...existing }
      for (const key of keys) delete rest[key]
      return rest
    })
  }

  const showProblems = (problems: CareerProblem[]) => {
    const byField: Record<string, string> = {}
    for (const problem of problems) byField[problem.field] ??= problem.message
    setErrors(byField)
    setSaveError(problems[0].message)
    // The first field with a problem takes the cursor, once the problems are on the page.
    setTimeout(() => document.querySelector<HTMLElement>("[aria-invalid='true']")?.focus(), 0)
  }

  const save = async () => {
    setSaveError("")
    const checked = checkForm(form)
    if (checked.problems.length) return showProblems(checked.problems)
    setSaving(true)
    try {
      const response = await fetch("/api/campaign/career", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fromForm(form)),
      })
      const result = await response.json().catch(() => ({})) as { career?: CareerProfile; error?: string; field?: string }
      if (!response.ok || !result.career) {
        const message = result.error || "Could not save your details."
        if (result.field) showProblems([{ field: result.field, message }])
        throw new Error(message)
      }
      setSaved(result.career)
      setForm(toForm(result.career))
      setErrors({})
      const starred = keySkillsOf(result.career).length
      // At the top, so the toast does not cover the Save button, which sits at the bottom right.
      toast.success("Details saved", {
        position: "top-center",
        description: starred
          ? profilePublic
            ? `${starred} starred ${starred === 1 ? "skill shows" : "skills show"} on your public profile.`
            : "Your profile is private, so nobody sees your starred skills yet."
          : result.career.skills.length ? "Star your best skills to show them on your public profile." : undefined,
        action: starred && profilePublic ? { label: "View profile", onClick: () => router.push(`/people/${encodeURIComponent(userId)}`) } : undefined,
      })
    } catch (caught) {
      setSaveError(caught instanceof Error ? caught.message : "Could not save your details.")
    } finally {
      setSaving(false)
    }
  }

  const discard = () => {
    setForm(toForm(saved))
    setErrors({})
    setSaveError("")
  }

  /** Puts what the resume gave into the form. Nothing is saved; an undo is offered. */
  const fill = (career: CareerProfile, message: string) => {
    const before = latestForm.current
    setForm(toForm(career))
    setErrors({})
    setSaveError("")
    toast.success(message, {
      position: "top-center",
      duration: 10_000,
      description: "Check the details below, then press Save.",
      action: { label: "Undo", onClick: () => setForm(before) },
    })
  }

  const goToDetails = () => {
    setTab("details")
    document.getElementById("career-tabs")?.scrollIntoView({ block: "start", behavior: "smooth" })
  }

  return (
    <Tabs id="career-tabs" value={tab} onValueChange={(value) => setTab(value as Tab)} className="scroll-mt-6 gap-4">
      <TabsList className="h-10 w-full sm:w-fit">
        <TabsTrigger value="answer" className="px-3"><MessageSquareText />Answer a question</TabsTrigger>
        <TabsTrigger value="details" className="px-3">
          <IdCard />My details
          {!hasDetails && !dirty && <Badge variant="secondary" className="ml-1">Start here</Badge>}
          {dirty && <span role="img" aria-label="Unsaved changes" title="Unsaved changes" className="ml-1 size-2 rounded-full bg-amber-500" />}
        </TabsTrigger>
      </TabsList>

      {/* Both panels stay in the page and the one not shown is hidden, so a half-written question is still there when you come back. */}
      <TabsContent value="answer" forceMount className="data-[state=inactive]:hidden">
        <AnswerPanel choice={choice} hasDetails={hasDetails} dirty={dirty} onGoToDetails={goToDetails} />
      </TabsContent>

      <TabsContent value="details" forceMount className="space-y-6 data-[state=inactive]:hidden">
        <ResumeAnalyzer resume={resume} choice={choice} current={current} onFill={fill} />
        <DetailsEditor form={form} setForm={setForm} errors={errors} onEdit={clearError} profilePublic={profilePublic} />

        <div className="sticky bottom-0 z-10 -mx-4 border-t bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p role="status" className={saveError ? "min-w-0 text-sm text-destructive" : "min-w-0 text-sm text-muted-foreground"}>
              {saveError || (dirty ? "You have changes that are not saved." : hasDetails ? "All changes are saved." : "Nothing saved yet.")}
            </p>
            <div className="flex items-center gap-2">
              {dirty && <Button type="button" variant="ghost" onClick={discard} disabled={saving}>Discard</Button>}
              <Button type="button" onClick={() => void save()} disabled={!dirty || saving}>
                {saving ? <Spinner /> : <Save className="size-4" />}
                {saving ? "Saving…" : "Save details"}
              </Button>
            </div>
          </div>
        </div>
      </TabsContent>
    </Tabs>
  )
}
