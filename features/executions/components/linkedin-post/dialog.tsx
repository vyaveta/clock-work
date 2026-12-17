"use client"

import { useLayoutEffect, useRef } from "react"
import Image from "next/image"
import { Controller, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import z from "zod"
import { GlobeIcon, ImageIcon, Link2Icon, TypeIcon, UploadIcon, UsersIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { UploadFileButton } from "@/features/files/components/upload-file-button"
import { UploadedImage } from "@/features/files/components/uploaded-image"
import { uploadedRef } from "@/features/files/lib/uploaded-ref"
import { LinkedInAccountPanel } from "@/features/linkedin/components/linkedin-account-panel"
import { LinkedInPreview } from "@/features/linkedin/components/linkedin-preview"
import { CharCount, Segmented, VariableChips, insertAtCursor } from "@/features/meta/components/post-fields"
import { isValidEndpoint } from "@/lib/url-utils"
import type { VariableInfo } from "@/lib/workflow-variables"
import { LINKEDIN_MAX_CHARS, LINKEDIN_POST_TYPES, type LinkedInPostData } from "./types"

const schema = z.object({
    variableName: z.string().min(1, "Name the result so later nodes can use it").regex(/^[A-Za-z_$][A-Za-z0-9_$]*$/, "Use letters, numbers and underscores; start with a letter."),
    credentialId: z.string().min(1, "Choose your LinkedIn app"),
    accountId: z.string().min(1, "Connect LinkedIn and choose a profile"),
    accountName: z.string(),
    postType: z.enum(["text", "link", "image"]),
    text: z.string().max(LINKEDIN_MAX_CHARS, `LinkedIn allows ${LINKEDIN_MAX_CHARS.toLocaleString()} characters`),
    link: z.string(),
    imageSource: z.enum(["url", "upload"]),
    imageUrl: z.string(),
    image: z.object({ id: z.string(), name: z.string() }).nullable(),
    visibility: z.enum(["PUBLIC", "CONNECTIONS"]),
}).superRefine((values, ctx) => {
    const issue = (path: "text" | "link" | "imageUrl" | "image", message: string) => ctx.addIssue({ code: "custom", path: [path], message })
    if (values.postType === "text" && !values.text.trim()) issue("text", "Write the post, or insert a variable that holds it")
    if (values.postType === "link" && !isValidEndpoint(values.link.trim())) issue("link", "Enter the link, or a variable that holds it")
    if (values.postType !== "image") return
    if (values.imageSource === "upload" && !values.image) issue("image", "Upload an image")
    if (values.imageSource === "url" && !isValidEndpoint(values.imageUrl.trim())) issue("imageUrl", "Enter the image's web address, or a variable that holds it")
})

const defaults = (values?: Partial<LinkedInPostData>): LinkedInPostData => ({
    variableName: values?.variableName ?? "linkedinPost",
    credentialId: values?.credentialId ?? "",
    accountId: values?.accountId ?? "",
    accountName: values?.accountName ?? "",
    postType: values?.postType ?? "text",
    text: values?.text ?? "",
    link: values?.link ?? "",
    imageSource: values?.imageSource ?? "url",
    imageUrl: values?.imageUrl ?? "",
    image: values?.image ?? null,
    visibility: values?.visibility ?? "PUBLIC",
})

export function LinkedInPostDialog({ open, onOpenChange, onSubmit, defaultValues, availableVariables = [] }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    onSubmit: (values: LinkedInPostData) => void
    defaultValues?: Partial<LinkedInPostData>
    availableVariables?: VariableInfo[]
}) {
    const form = useForm<LinkedInPostData>({ resolver: zodResolver(schema), defaultValues: defaults(defaultValues) })
    const textField = useRef<HTMLTextAreaElement | null>(null)
    const values = useWatch({ control: form.control }) as LinkedInPostData
    const uploading = values.imageSource === "upload"

    // A layout effect, so the reset lands before the account panel's own effects (which may pick
    // the only LinkedIn app) run: React runs child effects before parent effects.
    useLayoutEffect(() => {
        if (open) form.reset(defaults(defaultValues))
    }, [open, defaultValues, form])

    const previewImage = values.postType !== "image" ? null : uploading ? (values.image ? uploadedRef(values.image) : "") : values.imageUrl ?? ""

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[calc(100dvh-2rem)] gap-0 overflow-hidden p-0 sm:max-w-4xl">
                <form
                    onSubmit={form.handleSubmit((submitted) => { onSubmit({ ...submitted, link: submitted.link.trim(), imageUrl: submitted.imageUrl.trim() }); onOpenChange(false) })}
                    className="grid max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto]"
                >
                    <header className="flex items-center gap-3 border-b px-6 py-4">
                        <Image src="/logos/linkedin.svg" alt="" width={32} height={32} className="size-8" />
                        <div>
                            <DialogTitle>Post to LinkedIn</DialogTitle>
                            <DialogDescription>Publishes a post on your own profile. Use variables to post what an AI node wrote.</DialogDescription>
                        </div>
                    </header>

                    <div className="grid min-h-0 md:grid-cols-[minmax(0,1fr)_19rem]">
                        <FieldGroup className="min-h-0 gap-5 overflow-y-auto px-6 py-5">
                            {/* Both fields point at the panel: a failed save focuses it, and it says what is missing. */}
                            <Controller name="credentialId" control={form.control} render={({ field: app, fieldState: appState }) => (
                                <Controller name="accountId" control={form.control} render={({ field, fieldState }) => (
                                    <LinkedInAccountPanel
                                        ref={(element) => { app.ref(element); field.ref(element) }}
                                        invalid={appState.invalid || fieldState.invalid}
                                        credentialId={app.value}
                                        onCredentialChange={app.onChange}
                                        value={field.value}
                                        onChange={(account) => {
                                            field.onChange(account?.id ?? "")
                                            form.setValue("accountName", account?.name ?? "")
                                        }}
                                    />
                                )} />
                            )} />

                            <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-sm font-medium">What to post</p>
                                    <Controller name="postType" control={form.control} render={({ field }) => (
                                        <Segmented label="Post type" value={field.value} onChange={(next) => { field.onChange(next); form.clearErrors() }} options={[
                                            { value: "text", label: LINKEDIN_POST_TYPES.text, icon: TypeIcon },
                                            { value: "link", label: LINKEDIN_POST_TYPES.link, icon: Link2Icon },
                                            { value: "image", label: LINKEDIN_POST_TYPES.image, icon: ImageIcon },
                                        ]} />
                                    )} />
                                </div>

                                {values.postType === "link" && (
                                    <Controller name="link" control={form.control} render={({ field, fieldState }) => (
                                        <Field data-invalid={fieldState.invalid}>
                                            <Input {...field} aria-label="Link" aria-invalid={fieldState.invalid} placeholder="https://example.com/article or {{articleUrl}}" />
                                            <FieldDescription>LinkedIn builds the preview card from the page.</FieldDescription>
                                            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                                        </Field>
                                    )} />
                                )}

                                {values.postType === "image" && (
                                    <>
                                        <Controller name="imageSource" control={form.control} render={({ field }) => (
                                            <Segmented label="Image source" value={field.value} onChange={field.onChange} options={[
                                                { value: "url", label: "Image link", icon: Link2Icon },
                                                { value: "upload", label: "Upload", icon: UploadIcon },
                                            ]} />
                                        )} />
                                        {uploading ? (
                                            <Controller name="image" control={form.control} render={({ field, fieldState }) => (
                                                <Field data-invalid={fieldState.invalid}>
                                                    {field.value ? (
                                                        <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
                                                            <UploadedImage id={field.value.id} />
                                                            <span className="min-w-0 flex-1 truncate">{field.value.name}</span>
                                                            <Button type="button" variant="ghost" size="icon" className="size-6" aria-label="Remove image" onClick={() => field.onChange(null)}>
                                                                <XIcon className="size-3.5" />
                                                            </Button>
                                                        </div>
                                                    ) : (
                                                        <div><UploadFileButton label="Choose an image" accept=".png,.jpg,.jpeg" onUploaded={(file) => field.onChange({ id: file.id, name: file.name })} /></div>
                                                    )}
                                                    <FieldDescription>JPEG or PNG, up to 10 MB.</FieldDescription>
                                                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                                                </Field>
                                            )} />
                                        ) : (
                                            <Controller name="imageUrl" control={form.control} render={({ field, fieldState }) => (
                                                <Field data-invalid={fieldState.invalid}>
                                                    <Input {...field} aria-label="Image link" aria-invalid={fieldState.invalid} placeholder="https://example.com/photo.jpg or {{imageUrl}}" />
                                                    <FieldDescription>A public link straight to a JPEG, PNG or GIF, up to 10 MB.</FieldDescription>
                                                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                                                </Field>
                                            )} />
                                        )}
                                    </>
                                )}
                            </div>

                            <Controller name="text" control={form.control} render={({ field, fieldState }) => (
                                <Field data-invalid={fieldState.invalid}>
                                    <div className="flex items-baseline justify-between gap-2">
                                        <FieldLabel htmlFor="linkedin-text">Text{values.postType !== "text" && <span className="font-normal text-muted-foreground"> (optional)</span>}</FieldLabel>
                                        <span className="text-xs"><CharCount count={field.value.length} max={LINKEDIN_MAX_CHARS} /></span>
                                    </div>
                                    <Textarea
                                        {...field}
                                        ref={(element) => { field.ref(element); textField.current = element }}
                                        id="linkedin-text"
                                        className="min-h-32"
                                        aria-invalid={fieldState.invalid}
                                        placeholder="Write the post, or insert one from an AI node like {{aiPost}}"
                                    />
                                    <VariableChips variables={availableVariables} onInsert={(token) => field.onChange(insertAtCursor(textField.current, field.value, token))} />
                                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                                </Field>
                            )} />

                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-sm font-medium">Who can see it</p>
                                <Controller name="visibility" control={form.control} render={({ field }) => (
                                    <Segmented label="Who can see it" value={field.value} onChange={field.onChange} options={[
                                        { value: "PUBLIC", label: "Anyone", icon: GlobeIcon },
                                        { value: "CONNECTIONS", label: "Connections", icon: UsersIcon },
                                    ]} />
                                )} />
                            </div>

                            <Controller name="variableName" control={form.control} render={({ field, fieldState }) => (
                                <Field data-invalid={fieldState.invalid}>
                                    <FieldLabel htmlFor="linkedin-variable">Result variable</FieldLabel>
                                    <Input {...field} id="linkedin-variable" className="font-mono" aria-invalid={fieldState.invalid} />
                                    <FieldDescription>Later nodes can use {`{{${field.value || "linkedinPost"}.url}}`} to share the link to the post.</FieldDescription>
                                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                                </Field>
                            )} />
                        </FieldGroup>

                        <aside className="hidden min-h-0 overflow-y-auto border-l bg-muted/30 p-5 md:block">
                            <p className="mb-3 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Preview</p>
                            <LinkedInPreview name={values.accountName} text={values.text ?? ""} link={values.postType === "link" ? values.link ?? "" : ""} image={previewImage} visibility={values.visibility} />
                            <p className="mt-3 text-xs text-muted-foreground">Highlighted words are variables. They are filled in when the workflow runs.</p>
                        </aside>
                    </div>

                    <footer className="flex justify-end gap-2 border-t px-6 py-3.5">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                        <Button type="submit">Save</Button>
                    </footer>
                </form>
            </DialogContent>
        </Dialog>
    )
}
