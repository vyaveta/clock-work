"use client"

import { useState, type FormEvent } from "react"
import { ShieldCheckIcon } from "lucide-react"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { CredentialSelect } from "@/features/credentials/components/credential-select"
import {
    GITHUB_FIELDS, GITHUB_OPERATIONS, MAX_LIST, githubProblem, operationInfo,
    type GithubData, type GithubField, type GithubOperation, type GithubProblem,
} from "@/features/github/config"
import type { VariableInfo } from "@/lib/workflow-variables"
import { Note, ResultVariable, Section, Segmented, ToggleRow, VariableChips, insertAtCursor, useLastTextField } from "../shared/fields"
import { AsideTitle, NodeDialog } from "../shared/node-dialog"

type Errors = Partial<Record<GithubProblem["field"], string>>

const TEXT_FIELDS = ["repo", "issueNumber", "title", "body", "labels", "assignees", "limit", "path", "ref", "tag", "workflow"] as const
type TextField = (typeof TEXT_FIELDS)[number]

/** How each text setting looks: its label, placeholder and help. */
const FIELD_TEXT: Record<TextField, { label: string; placeholder: string; help?: string; area?: boolean }> = {
    repo: { label: "Repository", placeholder: "owner/name  or  https://github.com/owner/name", help: "Which repository to use. A GitHub link to it works too." },
    issueNumber: { label: "Issue or pull request number", placeholder: "12  or  {{github.number}}", help: "Issues and pull requests share numbers. A link to one works too." },
    title: { label: "Title", placeholder: "Bug: {{webhook.body.subject}}" },
    body: { label: "Text", placeholder: "Written in Markdown. Variables like {{item.Name}} are filled in.", area: true },
    labels: { label: "Labels", placeholder: "bug, help wanted", help: "Separate with commas or lines." },
    assignees: { label: "Assign to", placeholder: "octocat, hubot", help: "GitHub usernames, separated with commas or lines." },
    limit: { label: "How many", placeholder: "20", help: `Up to ${MAX_LIST}.` },
    path: { label: "File path", placeholder: "docs/README.md" },
    ref: { label: "Branch, tag or commit", placeholder: "main", help: "Leave empty for the default branch." },
    tag: { label: "Tag", placeholder: "v1.2.0" },
    workflow: { label: "Workflow file", placeholder: "deploy.yml", help: "The file name in .github/workflows. It needs a workflow_dispatch trigger." },
}

const GROUPS = [...new Set(GITHUB_OPERATIONS.map((item) => item.group))]

export function GithubDialog({ open, onOpenChange, value, onSave, variables }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    value: GithubData
    onSave: (value: GithubData) => void
    variables: VariableInfo[]
}) {
    const [form, setForm] = useState(value)
    const [errors, setErrors] = useState<Errors>({})
    const lastField = useLastTextField()

    // Each opening starts from the saved settings.
    const [wasOpen, setWasOpen] = useState(open)
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) {
            setForm(value)
            setErrors({})
        }
    }

    const set = (changes: Partial<GithubData>) => {
        setForm((current) => ({ ...current, ...changes }))
        setErrors({})
    }

    const info = operationInfo(form.operation)
    const shows = (field: GithubField) => info.fields.includes(field)

    // A chip goes into the field used last, or the first text field this action shows.
    const insertVariable = (token: string) => {
        const element = lastField.current()
        const name = (element?.name ?? "") as TextField
        const target = TEXT_FIELDS.includes(name) && shows(name) ? name : TEXT_FIELDS.find((field) => shows(field) && FIELD_TEXT[field].area) ?? TEXT_FIELDS.find(shows)!
        set({ [target]: insertAtCursor(target === name ? element : null, form[target], token) })
    }

    const save = (event: FormEvent) => {
        event.preventDefault()
        const next: GithubData = { ...form, repo: form.repo.trim(), issueNumber: form.issueNumber.trim(), limit: form.limit.trim(), path: form.path.trim(), ref: form.ref.trim(), tag: form.tag.trim(), workflow: form.workflow.trim() }
        const problem = githubProblem(next)
        if (problem) {
            setErrors({ [problem.field]: problem.message })
            return
        }
        onSave(next)
        onOpenChange(false)
    }

    const textField = (field: TextField) => {
        const { label, placeholder, help, area } = FIELD_TEXT[field]
        const common = {
            id: `github-${field}`,
            name: field,
            "data-variables": true,
            value: form[field],
            onChange: (event: { target: { value: string } }) => set({ [field]: event.target.value }),
            placeholder,
            "aria-invalid": !!errors[field],
            spellCheck: false,
        }
        return (
            <Field key={field} data-invalid={!!errors[field]}>
                <FieldLabel htmlFor={`github-${field}`}>{label}</FieldLabel>
                {area
                    ? <Textarea {...common} rows={5} className="max-h-72" />
                    : <Input {...common} autoComplete="off" className="font-mono text-[13px]" />}
                {errors[field] ? <FieldError>{errors[field]}</FieldError> : help ? <FieldDescription>{help}</FieldDescription> : null}
            </Field>
        )
    }

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon="/logos/github.svg"
            title="GitHub"
            description="Does one thing on a GitHub repository, with your own token."
            onSubmit={save}
            onFocusCapture={lastField.onFocusCapture}
            footer={<>Uses your GitHub token. GitHub charges nothing for this, and its rate limits apply to your account.</>}
            aside={(
                <>
                    <AsideTitle>{info.label}</AsideTitle>
                    <p className="text-xs text-muted-foreground">{info.hint}</p>
                    <div className="mt-6">
                        <AsideTitle>How it works</AsideTitle>
                        <ul className="list-disc space-y-2 pl-4 text-xs text-muted-foreground">
                            <li>It uses a personal access token you save under Credentials. The token only needs access to the repositories you use here.</li>
                            <li>To go through a list, like the issues this step lists, put another step inside a <span className="font-medium text-foreground">For each item</span> step.</li>
                            <li>A change is asked for once. If GitHub does not answer, the step stops and says so, so nothing is created twice.</li>
                            <li>To start a workflow from GitHub, use the <span className="font-medium text-foreground">GitHub</span> trigger.</li>
                        </ul>
                    </div>
                </>
            )}
        >
            <Section title="Your GitHub account" description="The token this step acts as.">
                <CredentialSelect
                    type="GITHUB"
                    enabled={open}
                    value={form.credentialId}
                    onChange={(credentialId) => set({ credentialId })}
                    error={errors.credentialId ? { message: errors.credentialId } : undefined}
                />
            </Section>

            <Section title="What to do">
                <Select value={form.operation} onValueChange={(operation) => set({ operation: operation as GithubOperation })}>
                    <SelectTrigger aria-label="What to do" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        {GROUPS.map((group) => (
                            <SelectGroup key={group}>
                                <SelectLabel>{group}</SelectLabel>
                                {GITHUB_OPERATIONS.filter((item) => item.group === group).map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
                            </SelectGroup>
                        ))}
                    </SelectContent>
                </Select>

                {TEXT_FIELDS.filter((field) => shows(field) && field !== "body").map(textField)}
                {shows("state") && (
                    <div className="space-y-1.5">
                        <p className="text-sm font-medium">Which ones</p>
                        <Segmented
                            label="Which ones"
                            value={form.state}
                            onChange={(state) => set({ state })}
                            options={[{ value: "open", label: "Open" }, { value: "closed", label: "Closed" }, { value: "all", label: "All" }]}
                        />
                    </div>
                )}
                {shows("body") && textField("body")}
                {shows("prerelease") && (
                    <ToggleRow checked={form.prerelease} onChange={(prerelease) => set({ prerelease })} title="Mark it as a pre-release">
                        A pre-release is shown as not ready for production.
                    </ToggleRow>
                )}
                <VariableChips variables={variables} onInsert={insertVariable} />
            </Section>

            {form.operation === "star" && (
                <Note icon={ShieldCheckIcon}>Stars show on the account behind the token. Only star what you mean to.</Note>
            )}

            <ResultVariable
                id="github-variable"
                value={form.variableName}
                onChange={(variableName) => set({ variableName })}
                error={errors.variableName}
                fallback="github"
                outputs={GITHUB_FIELDS[form.operation]}
            />
        </NodeDialog>
    )
}
