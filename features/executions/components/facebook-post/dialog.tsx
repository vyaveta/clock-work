"use client"

import { useLayoutEffect, useRef } from "react"
import Image from "next/image"
import { Controller, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import z from "zod"
import { Link2Icon, UploadIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { UploadFileButton } from "@/features/files/components/upload-file-button"
import { UploadedImage } from "@/features/files/components/uploaded-image"
import { uploadedRef } from "@/features/files/lib/uploaded-ref"
import { MetaAccountPanel } from "@/features/meta/components/meta-account-panel"
import { CharCount, Segmented, VariableChips, insertAtCursor } from "@/features/meta/components/post-fields"
import { FacebookPreview } from "@/features/meta/components/post-preview"
import { isValidEndpoint } from "@/lib/url-utils"
import type { VariableInfo } from "@/lib/workflow-variables"
import { FACEBOOK_MAX_CHARS, type FacebookPostData } from "./types"

const schema = z.object({
    variableName: z.string().min(1, "Name the result so later nodes can use it").regex(/^[A-Za-z_$][A-Za-z0-9_$]*$/, "Use letters, numbers and underscores; start with a letter."),
    credentialId: z.string().min(1, "Choose your Meta app"),
    pageId: z.string().min(1, "Connect Facebook and choose a Page"),
    pageName: z.string(),
    message: z.string().max(FACEBOOK_MAX_CHARS, `Facebook allows ${FACEBOOK_MAX_CHARS.toLocaleString()} characters`),
    link: z.string().refine((value) => !value.trim() || isValidEndpoint(value.trim()), "Enter a full web address, like https://example.com"),
    imageSource: z.enum(["none", "url", "upload"]),
    imageUrl: z.string(),
    image: z.object({ id: z.string(), name: z.string() }).nullable(),
}).superRefine((values, ctx) => {
    if (values.imageSource === "url" && !isValidEndpoint(values.imageUrl.trim())) {
        ctx.addIssue({ code: "custom", path: ["imageUrl"], message: "Enter the image's web address, or a variable that holds it" })
    }
    if (values.imageSource === "upload" && !values.image) ctx.addIssue({ code: "custom", path: ["image"], message: "Upload an image" })
    if (!values.message.trim() && !values.link.trim() && values.imageSource === "none") {
        ctx.addIssue({ code: "custom", path: ["message"], message: "Write something, or add a link or an image" })
    }
})

const defaults = (values?: Partial<FacebookPostData>): FacebookPostData => ({
    variableName: values?.variableName ?? "facebookPost",
    credentialId: values?.credentialId ?? "",
    pageId: values?.pageId ?? "",
    pageName: values?.pageName ?? "",
    message: values?.message ?? "",
    link: values?.link ?? "",
    imageSource: values?.imageSource ?? "none",
    imageUrl: values?.imageUrl ?? "",
    image: values?.image ?? null,
})

export function FacebookPostDialog({ open, onOpenChange, onSubmit, defaultValues, availableVariables = [] }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    onSubmit: (values: FacebookPostData) => void
    defaultValues?: Partial<FacebookPostData>
    availableVariables?: VariableInfo[]
}) {
    const form = useForm<FacebookPostData>({ resolver: zodResolver(schema), defaultValues: defaults(defaultValues) })
    const message = useRef<HTMLTextAreaElement | null>(null)
    const values = useWatch({ control: form.control }) as FacebookPostData

    // A layout effect, so the reset lands before the Meta panel's own effects (which may pick
    // the only Meta app) run: React runs child effects before parent effects.
    useLayoutEffect(() => {
        if (open) form.reset(defaults(defaultValues))
    }, [open, defaultValues, form])

    const previewImage = values.imageSource === "url" ? values.imageUrl : values.imageSource === "upload" ? uploadedRef(values.image) : null

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[calc(100dvh-2rem)] gap-0 overflow-hidden p-0 sm:max-w-4xl">
                <form
                    onSubmit={form.handleSubmit((submitted) => { onSubmit({ ...submitted, link: submitted.link.trim(), imageUrl: submitted.imageUrl.trim() }); onOpenChange(false) })}
                    className="grid max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto]"
                >
                    <header className="flex items-center gap-3 border-b px-6 py-4">
                        <Image src="/logos/facebook.svg" alt="" width={32} height={32} className="size-8" />
                        <div>
                            <DialogTitle>Post to Facebook</DialogTitle>
                            <DialogDescription>Publishes to a Facebook Page you manage. Use variables to post what an AI node wrote.</DialogDescription>
                        </div>
                    </header>

                    <div className="grid min-h-0 md:grid-cols-[minmax(0,1fr)_19rem]">
                        <FieldGroup className="min-h-0 gap-5 overflow-y-auto px-6 py-5">
                            {/* Both fields point at the panel: a failed save focuses it, and it says what is missing. */}
                            <Controller name="credentialId" control={form.control} render={({ field: app, fieldState: appState }) => (
                                <Controller name="pageId" control={form.control} render={({ field, fieldState }) => (
                                    <MetaAccountPanel
                                        kind="facebook"
                                        ref={(element) => { app.ref(element); field.ref(element) }}
                                        invalid={appState.invalid || fieldState.invalid}
                                        credentialId={app.value}
                                        onCredentialChange={app.onChange}
                                        value={field.value}
                                        onChange={(account) => {
                                            field.onChange(account?.id ?? "")
                                            form.setValue("pageName", account?.name ?? "")
                                        }}
                                    />
                                )} />
                            )} />

                            <Controller name="message" control={form.control} render={({ field, fieldState }) => (
                                <Field data-invalid={fieldState.invalid}>
                                    <div className="flex items-baseline justify-between">
                                        <FieldLabel htmlFor="facebook-message">Post text</FieldLabel>
                                        <span className="text-xs"><CharCount count={field.value.length} max={FACEBOOK_MAX_CHARS} /></span>
                                    </div>
                                    <Textarea
                                        {...field}
                                        ref={(element) => { field.ref(element); message.current = element }}
                                        id="facebook-message"
                                        className="min-h-32"
                                        aria-invalid={fieldState.invalid}
                                        placeholder="What do you want to share? For example {{aiPost}}"
                                    />
                                    <VariableChips variables={availableVariables} onInsert={(token) => field.onChange(insertAtCursor(message.current, field.value, token))} />
                                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                                </Field>
                            )} />

                            <Controller name="link" control={form.control} render={({ field, fieldState }) => (
                                <Field data-invalid={fieldState.invalid}>
                                    <FieldLabel htmlFor="facebook-link">Link <span className="font-normal text-muted-foreground">(optional)</span></FieldLabel>
                                    <Input {...field} id="facebook-link" aria-invalid={fieldState.invalid} placeholder="https://example.com/article" />
                                    <FieldDescription>Facebook shows a preview card for it. With an image, the link is added to the end of the text instead.</FieldDescription>
                                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                                </Field>
                            )} />

                            <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-sm font-medium">Image</p>
                                    <Controller name="imageSource" control={form.control} render={({ field }) => (
                                        <Segmented label="Image" value={field.value} onChange={field.onChange} options={[
                                            { value: "none", label: "None" },
                                            { value: "url", label: "Link", icon: Link2Icon },
                                            { value: "upload", label: "Upload", icon: UploadIcon },
                                        ]} />
                                    )} />
                                </div>
                                {values.imageSource === "url" && (
                                    <Controller name="imageUrl" control={form.control} render={({ field, fieldState }) => (
                                        <Field data-invalid={fieldState.invalid}>
                                            <Input {...field} aria-label="Image link" aria-invalid={fieldState.invalid} placeholder="https://example.com/photo.jpg or {{imageUrl}}" />
                                            <FieldDescription>A public link straight to a JPEG or PNG. Facebook downloads it when posting.</FieldDescription>
                                            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                                        </Field>
                                    )} />
                                )}
                                {values.imageSource === "upload" && (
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
                                                <div><UploadFileButton label="Choose an image" accept=".jpg,.jpeg,.png" onUploaded={(file) => field.onChange({ id: file.id, name: file.name })} /></div>
                                            )}
                                            <FieldDescription>JPEG or PNG, up to 10 MB. Uploaded straight to Facebook, so it works on localhost too.</FieldDescription>
                                            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                                        </Field>
                                    )} />
                                )}
                            </div>

                            <Controller name="variableName" control={form.control} render={({ field, fieldState }) => (
                                <Field data-invalid={fieldState.invalid}>
                                    <FieldLabel htmlFor="facebook-variable">Result variable</FieldLabel>
                                    <Input {...field} id="facebook-variable" className="font-mono" aria-invalid={fieldState.invalid} />
                                    <FieldDescription>Later nodes can use {`{{${field.value || "facebookPost"}.url}}`} to share the link to the post.</FieldDescription>
                                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                                </Field>
                            )} />
                        </FieldGroup>

                        <aside className="hidden min-h-0 overflow-y-auto border-l bg-muted/30 p-5 md:block">
                            <p className="mb-3 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Preview</p>
                            <FacebookPreview pageName={values.pageName} message={values.message ?? ""} link={values.link ?? ""} image={previewImage} />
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
