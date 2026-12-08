"use client"

import { useRef, useState, type FormEvent } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { RadioGroup as RadioGroupPrimitive } from "radix-ui"
import { ArrowUpRightIcon, BanIcon, CheckIcon, GlobeIcon, Loader2Icon, LockIcon, XIcon, type LucideIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { useIsClient } from "@/hooks/use-is-client"
import { CopyButton } from "@/features/executions/components/history/client-bits"
import { MAX_DESCRIPTION_LENGTH, MAX_TAGS, normalizeTags } from "../lib/sharing"
import { useUpdateSharing } from "../hooks/use-explore"

export type ShareableWorkflow = {
    id: string
    name: string
    isPublic: boolean
    publicId: string | null
    description: string | null
    tags: string[]
}

type Visibility = "private" | "public"

/** Who can see a workflow, and the description and tags Explore shows with it. */
export function ShareWorkflowDialog({ workflow, open, onOpenChange }: {
    workflow: ShareableWorkflow
    open: boolean
    onOpenChange: (open: boolean) => void
}) {
    const router = useRouter()
    const save = useUpdateSharing()
    const [visibility, setVisibility] = useState<Visibility>(workflow.isPublic ? "public" : "private")
    const [description, setDescription] = useState(workflow.description ?? "")
    const [tags, setTags] = useState(workflow.tags)
    const [problems, setProblems] = useState<{ description?: string; tags?: string }>({})
    const [wasOpen, setWasOpen] = useState(open)

    // Each opening starts from the saved settings.
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) {
            setVisibility(workflow.isPublic ? "public" : "private")
            setDescription(workflow.description ?? "")
            setTags(workflow.tags)
            setProblems({})
        }
    }

    const makingPublic = visibility === "public" && !workflow.isPublic
    const makingPrivate = visibility === "private" && workflow.isPublic

    const submit = (event: FormEvent) => {
        event.preventDefault()
        save.mutate({ id: workflow.id, isPublic: visibility === "public", description, tags }, {
            onSuccess: (saved) => {
                onOpenChange(false)
                if (makingPublic && saved.publicId) {
                    const publicId = saved.publicId
                    toast.success(`${saved.name} is public`, {
                        description: "It's listed in Explore now.",
                        action: { label: "View", onClick: () => router.push(`/explore/${publicId}`) },
                    })
                } else if (makingPrivate) {
                    toast.success(`${saved.name} is private`, { description: "It's no longer listed in Explore." })
                } else {
                    toast.success("Sharing settings saved")
                }
            },
            onError: (error) => {
                const field = error.data?.field
                if (field === "description" || field === "tags") setProblems({ [field]: error.message })
            },
        })
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
                <form onSubmit={submit} noValidate className="space-y-5">
                    <DialogHeader>
                        <DialogTitle>Share {workflow.name}</DialogTitle>
                        <DialogDescription>
                            Public workflows are listed in Explore, where anyone signed in to Clock Work can see the steps, star them and fork a copy.
                        </DialogDescription>
                    </DialogHeader>

                    <RadioGroupPrimitive.Root
                        value={visibility}
                        onValueChange={(value) => setVisibility(value as Visibility)}
                        aria-label="Who can see this workflow"
                        className="grid gap-2 sm:grid-cols-2"
                        disabled={save.isPending}
                    >
                        <VisibilityOption value="private" icon={LockIcon} title="Private" description="Only you can see it." />
                        <VisibilityOption value="public" icon={GlobeIcon} title="Public" description="Listed in Explore for everyone signed in." />
                    </RadioGroupPrimitive.Root>

                    <Field data-invalid={!!problems.description || undefined}>
                        <FieldLabel htmlFor="share-description">
                            Description <span className="font-normal text-muted-foreground">(optional)</span>
                        </FieldLabel>
                        <Textarea
                            id="share-description"
                            value={description}
                            onChange={(event) => { setDescription(event.target.value); setProblems({}) }}
                            maxLength={MAX_DESCRIPTION_LENGTH}
                            rows={3}
                            placeholder="What it does, and who it's for"
                            aria-invalid={!!problems.description}
                            disabled={save.isPending}
                            className="resize-none"
                        />
                        {problems.description
                            ? <FieldError>{problems.description}</FieldError>
                            : (
                                <FieldDescription className="flex justify-between gap-3">
                                    <span>Shown on its card in Explore.</span>
                                    <span className="tabular-nums">{description.length}/{MAX_DESCRIPTION_LENGTH}</span>
                                </FieldDescription>
                            )}
                    </Field>

                    <Field data-invalid={!!problems.tags || undefined}>
                        <FieldLabel htmlFor="share-tags">
                            Tags <span className="font-normal text-muted-foreground">(optional)</span>
                        </FieldLabel>
                        <TagInput
                            id="share-tags"
                            tags={tags}
                            onChange={(next) => { setTags(next); setProblems({}) }}
                            invalid={!!problems.tags}
                            disabled={save.isPending}
                        />
                        {problems.tags
                            ? <FieldError>{problems.tags}</FieldError>
                            : <FieldDescription>Up to {MAX_TAGS}, like job-search or ai. Press Enter or a comma after each one.</FieldDescription>}
                    </Field>

                    {visibility === "public" && <WhatIsShared />}
                    {visibility === "public" && workflow.isPublic && workflow.publicId && <PublicLink publicId={workflow.publicId} />}

                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                        <Button type="submit" disabled={save.isPending}>
                            {save.isPending && <Loader2Icon className="animate-spin" />}
                            {makingPublic ? "Make public" : makingPrivate ? "Make private" : "Save"}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}

function VisibilityOption({ value, icon: Icon, title, description }: { value: Visibility; icon: LucideIcon; title: string; description: string }) {
    return (
        <RadioGroupPrimitive.Item
            value={value}
            className={cn(
                "group/option relative flex items-start gap-3 rounded-lg border bg-background p-3 text-left outline-none transition-colors",
                "hover:border-foreground/25 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-60",
                "data-[state=checked]:border-primary data-[state=checked]:ring-1 data-[state=checked]:ring-primary",
            )}
        >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-md border bg-muted/50 text-muted-foreground group-data-[state=checked]/option:border-primary/30 group-data-[state=checked]/option:bg-primary/10 group-data-[state=checked]/option:text-primary">
                <Icon className="size-4" />
            </span>
            <span className="min-w-0 pr-5">
                <span className="block text-sm font-medium">{title}</span>
                <span className="block text-xs text-muted-foreground">{description}</span>
            </span>
            <span className="absolute top-2 right-2 hidden size-4 items-center justify-center rounded-full bg-primary text-primary-foreground group-data-[state=checked]/option:flex">
                <CheckIcon className="size-2.5" strokeWidth={3} />
            </span>
        </RadioGroupPrimitive.Item>
    )
}

/** Chips for the tags so far, and a box for the next one. */
function TagInput({ id, tags, onChange, invalid, disabled }: {
    id: string
    tags: string[]
    onChange: (tags: string[]) => void
    invalid: boolean
    disabled: boolean
}) {
    const input = useRef<HTMLInputElement>(null)
    const [draft, setDraft] = useState("")
    const full = tags.length >= MAX_TAGS

    const add = (text: string) => {
        setDraft("")
        const next = normalizeTags([...tags, ...text.split(",")]).slice(0, MAX_TAGS)
        if (next.length !== tags.length) onChange(next)
    }

    return (
        <div
            onClick={() => input.current?.focus()}
            data-invalid={invalid || undefined}
            className={cn(
                "flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border border-input bg-transparent px-2 py-1.5 shadow-xs transition-[color,box-shadow] dark:bg-input/30",
                "focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50",
                "data-invalid:border-destructive data-invalid:ring-destructive/20 dark:data-invalid:ring-destructive/40",
                disabled && "pointer-events-none opacity-50",
            )}
        >
            {tags.map((tag) => (
                <span key={tag} className="inline-flex items-center gap-0.5 rounded-md bg-secondary py-0.5 pr-0.5 pl-2 text-xs font-medium text-secondary-foreground">
                    #{tag}
                    <button
                        type="button"
                        onClick={(event) => { event.stopPropagation(); onChange(tags.filter((item) => item !== tag)) }}
                        className="rounded-sm p-0.5 text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
                        aria-label={`Remove the tag ${tag}`}
                    >
                        <XIcon className="size-3" />
                    </button>
                </span>
            ))}
            {full ? (
                <span className="px-1 text-xs text-muted-foreground">That&apos;s the most tags</span>
            ) : (
                <input
                    ref={input}
                    id={id}
                    value={draft}
                    onChange={(event) => {
                        const value = event.target.value
                        if (value.includes(",")) add(value)
                        else setDraft(value)
                    }}
                    onKeyDown={(event) => {
                        if (event.key === "Enter") {
                            // Enter adds the tag; it never sends the form from here.
                            event.preventDefault()
                            if (draft.trim()) add(draft)
                        } else if (event.key === "Backspace" && !draft && tags.length) {
                            onChange(tags.slice(0, -1))
                        }
                    }}
                    onBlur={() => { if (draft.trim()) add(draft) }}
                    maxLength={40}
                    placeholder={tags.length ? "Add another" : "job-search, ai, email"}
                    aria-invalid={invalid}
                    disabled={disabled}
                    className="h-6 min-w-28 flex-1 bg-transparent px-1 text-sm outline-none placeholder:text-muted-foreground"
                />
            )}
        </div>
    )
}

function WhatIsShared() {
    return (
        <div className="grid gap-3 rounded-lg border bg-muted/30 p-3 text-xs sm:grid-cols-2">
            <div>
                <p className="flex items-center gap-1.5 font-medium"><CheckIcon className="size-3.5 text-primary" />Shared</p>
                <p className="mt-1 text-muted-foreground">
                    The steps, how they connect, and their settings, such as prompts, message text and links. People see the last saved version.
                </p>
            </div>
            <div>
                <p className="flex items-center gap-1.5 font-medium"><BanIcon className="size-3.5 text-muted-foreground" />Never shared</p>
                <p className="mt-1 text-muted-foreground">
                    Credentials, connected Google and Meta accounts, spreadsheets, uploaded files and email addresses. Keep other secrets out of step settings.
                </p>
            </div>
        </div>
    )
}

function PublicLink({ publicId }: { publicId: string }) {
    const isClient = useIsClient()
    const path = `/explore/${publicId}`
    const url = isClient ? `${window.location.origin}${path}` : path
    return (
        <Field>
            <FieldLabel htmlFor="share-link">Link</FieldLabel>
            <div className="flex gap-2">
                <Input id="share-link" value={url} readOnly onFocus={(event) => event.target.select()} className="min-w-0 flex-1 font-mono text-xs" />
                <CopyButton value={url} label="Copy" className="h-9 shrink-0 border" />
                <Button variant="outline" size="icon" asChild>
                    <Link href={path} aria-label="Open its page in Explore"><ArrowUpRightIcon /></Link>
                </Button>
            </div>
            <FieldDescription>Only people signed in to Clock Work can open it.</FieldDescription>
        </Field>
    )
}
