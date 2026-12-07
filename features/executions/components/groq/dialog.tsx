"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import z from "zod"
import { Check, ChevronsUpDown, LoaderCircle, PlusIcon, Search, SparklesIcon, XIcon, ZapIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { CredentialSelect } from "@/features/credentials/components/credential-select"
import type { VariableInfo } from "@/lib/workflow-variables"
import { ResultVariable, Section, VARIABLE_NAME_HINT, VariableChips, insertAtCursor, isVariableName, useLastTextField } from "../shared/fields"
import { NodeDialog } from "../shared/node-dialog"

type GroqModelOption = {
  id: string
  displayName: string
  description: string
  badges: string[]
}

const GroqSchema = z.object({
  credentialId: z.string().min(1, { message: "Choose a Groq credential" }),
  model: z.string().min(1, { message: "Choose a Groq model" }),
  systemPrompt: z.string().optional(),
  userPrompt: z.string().trim().min(1, { message: "Write what the AI should do" }),
  variableName: z.string().refine(isVariableName, VARIABLE_NAME_HINT),
})

export type GroqFormType = z.infer<typeof GroqSchema>

/** Ready-made prompts for common jobs; `{{input}}` becomes the first variable from earlier steps. */
const STARTERS = [
  { label: "Summarize", prompt: "Summarize the text below in three short bullet points.\n\n{{input}}" },
  { label: "Write an email", prompt: "Write a short, friendly email about the details below. Reply with the email body only.\n\n{{input}}" },
  { label: "Classify", prompt: "Classify the message below as one of: question, complaint, praise, other. Reply with the label only.\n\n{{input}}" },
  { label: "Extract details", prompt: "Find the name, email address and company in the text below. Reply only with JSON using the keys name, email and company.\n\n{{input}}" },
]

const toValues = (data?: Partial<GroqFormType>): GroqFormType => ({
  credentialId: data?.credentialId ?? "",
  variableName: data?.variableName || "groq",
  model: data?.model ?? "",
  systemPrompt: data?.systemPrompt ?? "",
  userPrompt: data?.userPrompt ?? "",
})

interface GroqDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (values: GroqFormType) => void
  defaultValues?: Partial<GroqFormType>
  /** Variables available from upstream nodes in the workflow graph */
  availableVariables?: VariableInfo[]
}

export const GroqDialog = ({ open, onOpenChange, onSubmit, defaultValues, availableVariables = [] }: GroqDialogProps) => {
  // Models listed for the chosen credential; kept by key so a new credential shows as loading.
  const [modelList, setModelList] = useState<{ key: string; models?: GroqModelOption[]; error?: string } | null>(null)
  const [modelPickerOpen, setModelPickerOpen] = useState(false)
  const [modelSearch, setModelSearch] = useState("")
  const [showInstructions, setShowInstructions] = useState(false)
  const lastField = useLastTextField()
  const promptRef = useRef<HTMLTextAreaElement | null>(null)

  const form = useForm<GroqFormType>({ resolver: zodResolver(GroqSchema), defaultValues: toValues(defaultValues) })
  const credentialId = useWatch({ control: form.control, name: "credentialId" })
  const userPrompt = useWatch({ control: form.control, name: "userPrompt" }) ?? ""

  // List with the selected credential; before one is chosen the route uses the server key.
  const modelsKey = open ? credentialId || "server" : null
  useEffect(() => {
    if (!modelsKey) return
    const controller = new AbortController()
    fetch(`/api/groq/models${credentialId ? `?credentialId=${encodeURIComponent(credentialId)}` : ""}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load Groq models")
        return (await response.json()) as { models: GroqModelOption[] }
      })
      .then(({ models }) => setModelList({ key: modelsKey, models }))
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === "AbortError") return
        setModelList({ key: modelsKey, error: error instanceof Error ? error.message : "Could not load Groq models" })
      })
    return () => controller.abort()
  }, [modelsKey, credentialId])
  const currentList = modelList?.key === modelsKey ? modelList : null
  const availableModels = useMemo(() => currentList?.models ?? [], [currentList])
  const modelsLoaded = !!currentList?.models
  const modelsError = currentList?.error ?? null
  const modelsLoading = !!modelsKey && !currentList

  useEffect(() => {
    if (open) form.reset(toValues(defaultValues))
  }, [open, defaultValues, form])

  // Each opening shows the instructions box only when there are instructions.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setShowInstructions(!!defaultValues?.systemPrompt)
  }

  useEffect(() => {
    if (!open || !modelsLoaded) return
    const currentModel = form.getValues("model")
    if (!currentModel || availableModels.some((model) => model.id === currentModel)) return
    // Ask the user to choose again when a saved model is no longer available.
    form.setValue("model", "", { shouldValidate: true })
  }, [open, modelsLoaded, availableModels, form])

  const models = availableModels.some((model) => model.id === defaultValues?.model)
    ? availableModels
    : !modelsLoaded && defaultValues?.model
      ? [{ id: defaultValues.model, displayName: defaultValues.model, description: "Previously selected model", badges: ["Text"] }, ...availableModels]
      : availableModels

  const filteredModels = models.filter((model) =>
    `${model.id} ${model.displayName} ${model.description} ${model.badges.join(" ")}`.toLowerCase().includes(modelSearch.trim().toLowerCase()),
  )

  const insertVariable = (token: string) => {
    const element = lastField.current()
    const name = (element?.name === "systemPrompt" ? "systemPrompt" : "userPrompt") as "systemPrompt" | "userPrompt"
    form.setValue(name, insertAtCursor(element ?? promptRef.current, form.getValues(name) ?? "", token), { shouldDirty: true })
  }

  const applyStarter = (prompt: string) => {
    const input = availableVariables[0] ? `{{${availableVariables[0].path}}}` : ""
    form.setValue("userPrompt", prompt.replace("{{input}}", input).trimEnd(), { shouldDirty: true, shouldValidate: form.formState.isSubmitted })
    requestAnimationFrame(() => promptRef.current?.focus())
  }

  return (
    <NodeDialog
      open={open}
      onOpenChange={onOpenChange}
      icon={ZapIcon}
      title="Groq"
      description="Asks a fast open model on Groq to write, summarize or sort text. Its answer is passed to the next steps."
      onSubmit={form.handleSubmit((values) => { onSubmit(values); onOpenChange(false) })}
      onFocusCapture={lastField.onFocusCapture}
    >
      <Section title="Model">
        <div className="grid gap-4 sm:grid-cols-2">
          <Controller name="credentialId" control={form.control} render={({ field, fieldState }) => (
            <CredentialSelect type="GROQ" enabled={open} value={field.value} onChange={field.onChange} error={fieldState.error} />
          )} />

          <Controller name="model" control={form.control} render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel>AI model <span className="text-xs font-normal text-muted-foreground">Required</span></FieldLabel>
              <Popover open={modelPickerOpen} onOpenChange={(nextOpen) => {
                setModelPickerOpen(nextOpen)
                if (nextOpen) setModelSearch("")
              }}>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    role="combobox"
                    aria-expanded={modelPickerOpen}
                    aria-invalid={fieldState.invalid}
                    className="h-9 w-full justify-between text-left font-normal"
                  >
                    <span className={cn("truncate", !field.value && "text-muted-foreground")}>
                      {models.find((model) => model.id === field.value)?.displayName ?? (modelsLoading ? "Loading models…" : "Choose a model…")}
                    </span>
                    {modelsLoading ? <LoaderCircle className="ml-2 size-4 shrink-0 animate-spin text-muted-foreground" /> : <ChevronsUpDown className="ml-2 size-4 shrink-0 text-muted-foreground" />}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="max-h-[calc(100dvh-2rem)] w-(--radix-popover-trigger-width) min-w-80 overflow-hidden p-0" align="start">
                  <div className="flex items-center gap-2 border-b px-3">
                    <Search className="size-4 shrink-0 text-muted-foreground" />
                    <Input
                      autoFocus
                      aria-label="Search Groq models"
                      placeholder="Search models or capabilities…"
                      value={modelSearch}
                      onChange={(event) => setModelSearch(event.target.value)}
                      className="h-10 border-0 px-0 shadow-none focus-visible:ring-0"
                    />
                  </div>
                  <div
                    role="listbox"
                    aria-label="Groq models"
                    className="overscroll-contain"
                    style={{ height: "min(18rem, 50dvh)", overflowY: "auto", scrollbarGutter: "stable" }}
                    onWheel={(event) => {
                      // The dialog behind would otherwise take the scroll.
                      const list = event.currentTarget
                      const maxScroll = list.scrollHeight - list.clientHeight
                      const nextScroll = Math.max(0, Math.min(maxScroll, list.scrollTop + event.deltaY))
                      if (maxScroll > 0 && nextScroll !== list.scrollTop) {
                        event.preventDefault()
                        event.stopPropagation()
                        list.scrollTop = nextScroll
                      }
                    }}
                  >
                    {modelsLoading && (
                      <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
                        <LoaderCircle className="size-4 animate-spin" /> Loading Groq models…
                      </div>
                    )}
                    {!modelsLoading && filteredModels.length === 0 && (
                      <div className="px-3 py-8 text-center text-sm text-muted-foreground">
                        {models.length === 0 ? "No Groq models are available." : "No models match your search."}
                      </div>
                    )}
                    {!modelsLoading && filteredModels.map((model) => (
                      <button
                        key={model.id}
                        type="button"
                        role="option"
                        aria-selected={field.value === model.id}
                        onClick={() => {
                          field.onChange(model.id)
                          setModelPickerOpen(false)
                        }}
                        className="flex w-full items-start gap-2 border-b px-3 py-2.5 text-left transition-colors last:border-0 hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                      >
                        <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center">
                          {field.value === model.id && <Check className="size-4" />}
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col gap-1">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium">{model.displayName}</span>
                            {model.badges.map((badge) => (
                              <Badge key={badge} variant="secondary" className={cn("h-5 px-1.5 text-[10px]", badge === "Free" && "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400")}>{badge}</Badge>
                            ))}
                          </span>
                          <span className="truncate text-xs text-muted-foreground">{model.id}</span>
                          {model.description && <span className="line-clamp-2 text-xs text-muted-foreground">{model.description}</span>}
                        </span>
                      </button>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
              {field.value && <FieldDescription className="truncate font-mono text-[11px]">{field.value}</FieldDescription>}
              {modelsError && <FieldError>{modelsError}</FieldError>}
              {modelsLoaded && !modelsError && models.length === 0 && <FieldDescription>No Groq models are available for this API key.</FieldDescription>}
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )} />
        </div>
      </Section>

      <Section
        title="Prompt"
        description="What the AI should do. Insert values from earlier steps so each run works on fresh data."
        action={!showInstructions && (
          <Button type="button" variant="ghost" size="sm" className="text-primary" onClick={() => setShowInstructions(true)}>
            <PlusIcon className="size-3.5" />Instructions
          </Button>
        )}
      >
        {showInstructions && (
          <Controller name="systemPrompt" control={form.control} render={({ field }) => (
            <Field>
              <div className="flex items-baseline justify-between gap-2">
                <FieldLabel htmlFor="groq-system">Instructions <span className="font-normal text-muted-foreground">· optional</span></FieldLabel>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  onClick={() => { form.setValue("systemPrompt", ""); setShowInstructions(false) }}
                >
                  <XIcon className="size-3" />Remove
                </button>
              </div>
              <Textarea {...field} id="groq-system" data-variables className="min-h-16 text-sm" placeholder="How the AI should behave, e.g. You write short, friendly replies in British English." />
            </Field>
          )} />
        )}

        <Controller name="userPrompt" control={form.control} render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <div className="flex items-baseline justify-between gap-2">
              <FieldLabel htmlFor="groq-prompt">Prompt</FieldLabel>
              <span className="text-xs text-muted-foreground tabular-nums">{userPrompt.length.toLocaleString()} characters</span>
            </div>
            <Textarea
              {...field}
              ref={(element) => { field.ref(element); promptRef.current = element }}
              id="groq-prompt"
              data-variables
              className="min-h-36 text-sm"
              aria-invalid={fieldState.invalid}
              placeholder="e.g. Write a two-line thank-you note to {{googleForm.respondentEmail}}"
            />
            {!userPrompt.trim() && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="flex items-center gap-1 text-xs text-muted-foreground"><SparklesIcon className="size-3" />Start from:</span>
                {STARTERS.map((starter) => (
                  <button key={starter.label} type="button" onClick={() => applyStarter(starter.prompt)} className="rounded-full border px-2.5 py-0.5 text-xs transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary">
                    {starter.label}
                  </button>
                ))}
              </div>
            )}
            <VariableChips
              variables={availableVariables}
              onInsert={insertVariable}
              empty="Connect a trigger or another step before this one to use its data in the prompt."
            />
            <FieldDescription>
              Tip: <code className="rounded bg-muted px-1 text-[11px]">{"{{json name}}"}</code> puts a whole object in, like every column of a sheet row.
            </FieldDescription>
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </Field>
        )} />
      </Section>

      <Controller name="variableName" control={form.control} render={({ field, fieldState }) => (
        <ResultVariable id="groq-variable" value={field.value} onChange={field.onChange} error={fieldState.error?.message} outputs={[]} fallback="groq" wholeValue="The text the AI wrote" />
      )} />
    </NodeDialog>
  )
}
