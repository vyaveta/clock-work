"use client"

import { useLayoutEffect, useRef, useState } from "react"
import Image from "next/image"
import { Controller, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import z from "zod"
import { ClapperboardIcon, ImageIcon, InfoIcon, Link2Icon, UploadIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { UploadFileButton } from "@/features/files/components/upload-file-button"
import { UploadedImage } from "@/features/files/components/uploaded-image"
import { uploadedRef } from "@/features/files/lib/uploaded-ref"
import { MetaAccountPanel } from "@/features/meta/components/meta-account-panel"
import { CharCount, Segmented, VariableChips, insertAtCursor } from "@/features/meta/components/post-fields"
import { InstagramPreview } from "@/features/meta/components/post-preview"
import { isValidEndpoint } from "@/lib/url-utils"
import type { VariableInfo } from "@/lib/workflow-variables"
import { INSTAGRAM_LIMITS, countHashtags, countMentions, type InstagramPostData } from "./types"

const schema = z.object({
    variableName: z.string().min(1, "Name the result so later nodes can use it").regex(/^[A-Za-z_$][A-Za-z0-9_$]*$/, "Use letters, numbers and underscores; start with a letter."),
    credentialId: z.string().min(1, "Choose your Meta app"),
    accountId: z.string().min(1, "Connect Facebook and choose an Instagram account"),
    accountName: z.string(),
    mediaType: z.enum(["image", "reel"]),
    mediaSource: z.enum(["url", "upload"]),
    mediaUrl: z.string(),
    image: z.object({ id: z.string(), name: z.string() }).nullable(),
    caption: z.string()
        .max(INSTAGRAM_LIMITS.chars, `Instagram allows ${INSTAGRAM_LIMITS.chars.toLocaleString()} characters`)
        .refine((text) => countHashtags(text) <= INSTAGRAM_LIMITS.hashtags, `Instagram allows ${INSTAGRAM_LIMITS.hashtags} hashtags`)
        .refine((text) => countMentions(text) <= INSTAGRAM_LIMITS.mentions, `Instagram allows ${INSTAGRAM_LIMITS.mentions} @mentions`),
    shareToFeed: z.boolean(),
}).superRefine((values, ctx) => {
    const upload = values.mediaType === "image" && values.mediaSource === "upload"
    if (upload && !values.image) ctx.addIssue({ code: "custom", path: ["image"], message: "Upload a JPEG image" })
    if (!upload && !isValidEndpoint(values.mediaUrl.trim())) {
        ctx.addIssue({ code: "custom", path: ["mediaUrl"], message: `Enter the ${values.mediaType === "reel" ? "video" : "image"}'s web address, or a variable that holds it` })
    }
})

const defaults = (values?: Partial<InstagramPostData>): InstagramPostData => ({
    variableName: values?.variableName ?? "instagramPost",
    credentialId: values?.credentialId ?? "",
    accountId: values?.accountId ?? "",
    accountName: values?.accountName ?? "",
    mediaType: values?.mediaType ?? "image",
    mediaSource: values?.mediaSource ?? "url",
    mediaUrl: values?.mediaUrl ?? "",
    image: values?.image ?? null,
    caption: values?.caption ?? "",
    shareToFeed: values?.shareToFeed ?? true,
})

export function InstagramPostDialog({ open, onOpenChange, onSubmit, defaultValues, availableVariables = [] }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    onSubmit: (values: InstagramPostData) => void
    defaultValues?: Partial<InstagramPostData>
    availableVariables?: VariableInfo[]
}) {
    const form = useForm<InstagramPostData>({ resolver: zodResolver(schema), defaultValues: defaults(defaultValues) })
    const caption = useRef<HTMLTextAreaElement | null>(null)
    const [publicUploads, setPublicUploads] = useState(true)
    const values = useWatch({ control: form.control }) as InstagramPostData
    const reel = values.mediaType === "reel"
    const uploading = !reel && values.mediaSource === "upload"

    // A layout effect, so the reset lands before the Meta panel's own effects (which may pick
    // the only Meta app) run: React runs child effects before parent effects.
    useLayoutEffect(() => {
        if (open) form.reset(defaults(defaultValues))
    }, [open, defaultValues, form])

    const previewMedia = uploading ? uploadedRef(values.image) : values.mediaUrl ?? ""

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[calc(100dvh-2rem)] gap-0 overflow-hidden p-0 sm:max-w-4xl">
                <form
                    onSubmit={form.handleSubmit((submitted) => { onSubmit({ ...submitted, mediaUrl: submitted.mediaUrl.trim() }); onOpenChange(false) })}
                    className="grid max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto]"
                >
                    <header className="flex items-center gap-3 border-b px-6 py-4">
                        <Image src="/logos/instagram.svg" alt="" width={32} height={32} className="size-8" />
                        <div>
                            <DialogTitle>Post to Instagram</DialogTitle>
                            <DialogDescription>Publishes a photo or reel to an Instagram professional account. Use variables to post what an AI node wrote.</DialogDescription>
                        </div>
                    </header>

                    <div className="grid min-h-0 md:grid-cols-[minmax(0,1fr)_19rem]">
                        <FieldGroup className="min-h-0 gap-5 overflow-y-auto px-6 py-5">
                            {/* Both fields point at the panel: a failed save focuses it, and it says what is missing. */}
                            <Controller name="credentialId" control={form.control} render={({ field: app, fieldState: appState }) => (
                                <Controller name="accountId" control={form.control} render={({ field, fieldState }) => (
                                    <MetaAccountPanel
                                        kind="instagram"
                                        ref={(element) => { app.ref(element); field.ref(element) }}
                                        invalid={appState.invalid || fieldState.invalid}
                                        credentialId={app.value}
                                        onCredentialChange={app.onChange}
                                        value={field.value}
                                        onConnection={(connection) => setPublicUploads(connection.publicUploads)}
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
                                    <Controller name="mediaType" control={form.control} render={({ field }) => (
                                        <Segmented label="Post type" value={field.value} onChange={field.onChange} options={[
                                            { value: "image", label: "Photo", icon: ImageIcon },
                                            { value: "reel", label: "Reel", icon: ClapperboardIcon },
                                        ]} />
                                    )} />
                                </div>

                                {!reel && (
                                    <Controller name="mediaSource" control={form.control} render={({ field }) => (
                                        <Segmented label="Image source" value={field.value} onChange={field.onChange} options={[
                                            { value: "url", label: "Image link", icon: Link2Icon },
                                            { value: "upload", label: "Upload JPEG", icon: UploadIcon, disabled: !publicUploads && field.value !== "upload", title: publicUploads ? undefined : "Needs Clock Work on a public address" },
                                        ]} />
                                    )} />
                                )}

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
                                                <div><UploadFileButton label="Choose a JPEG" accept=".jpg,.jpeg" onUploaded={(file) => field.onChange({ id: file.id, name: file.name })} /></div>
                                            )}
                                            <FieldDescription>JPEG only, up to 8 MB, between 4:5 portrait and 1.91:1 landscape.</FieldDescription>
                                            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                                        </Field>
                                    )} />
                                ) : (
                                    <Controller name="mediaUrl" control={form.control} render={({ field, fieldState }) => (
                                        <Field data-invalid={fieldState.invalid}>
                                            <Input
                                                {...field}
                                                aria-label={reel ? "Video link" : "Image link"}
                                                aria-invalid={fieldState.invalid}
                                                placeholder={reel ? "https://example.com/clip.mp4 or {{video.url}}" : "https://example.com/photo.jpg or {{image.url}}"}
                                            />
                                            <FieldDescription>
                                                {reel
                                                    ? "A public link straight to an MP4 or MOV file, 3 to 90 seconds long. Instagram downloads it, which can take a minute. For a video from your assets, use {{video.url}} from an Assets step."
                                                    : "A public link straight to a JPEG. Instagram downloads it when posting. For a picture from your assets, use {{image.url}} from an Assets step."}
                                            </FieldDescription>
                                            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                                        </Field>
                                    )} />
                                )}

                                {!reel && !publicUploads && (
                                    <p className="flex gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                                        <InfoIcon className="mt-px size-3.5 shrink-0" />
                                        Instagram downloads images from a link, so uploading needs Clock Work on a public https address (NEXT_PUBLIC_APP_URL). On localhost, use an image link.
                                    </p>
                                )}

                                {reel && (
                                    <Controller name="shareToFeed" control={form.control} render={({ field }) => (
                                        <label className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-sm">
                                            <span>
                                                Also show in the profile grid
                                                <span className="block text-xs text-muted-foreground">Off: the reel only appears in the Reels tab.</span>
                                            </span>
                                            <Switch checked={field.value} onCheckedChange={field.onChange} />
                                        </label>
                                    )} />
                                )}
                            </div>

                            <Controller name="caption" control={form.control} render={({ field, fieldState }) => (
                                <Field data-invalid={fieldState.invalid}>
                                    <div className="flex items-baseline justify-between gap-2">
                                        <FieldLabel htmlFor="instagram-caption">Caption</FieldLabel>
                                        <span className="flex gap-3 text-xs">
                                            <CharCount count={countHashtags(field.value)} max={INSTAGRAM_LIMITS.hashtags} label="#" />
                                            <CharCount count={field.value.length} max={INSTAGRAM_LIMITS.chars} />
                                        </span>
                                    </div>
                                    <Textarea
                                        {...field}
                                        ref={(element) => { field.ref(element); caption.current = element }}
                                        id="instagram-caption"
                                        className="min-h-32"
                                        aria-invalid={fieldState.invalid}
                                        placeholder="Write a caption, or insert one from an AI node like {{aiCaption}}"
                                    />
                                    <VariableChips variables={availableVariables} onInsert={(token) => field.onChange(insertAtCursor(caption.current, field.value, token))} />
                                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                                </Field>
                            )} />

                            <Controller name="variableName" control={form.control} render={({ field, fieldState }) => (
                                <Field data-invalid={fieldState.invalid}>
                                    <FieldLabel htmlFor="instagram-variable">Result variable</FieldLabel>
                                    <Input {...field} id="instagram-variable" className="font-mono" aria-invalid={fieldState.invalid} />
                                    <FieldDescription>Later nodes can use {`{{${field.value || "instagramPost"}.url}}`} to share the link to the post.</FieldDescription>
                                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                                </Field>
                            )} />
                        </FieldGroup>

                        <aside className="hidden min-h-0 overflow-y-auto border-l bg-muted/30 p-5 md:block">
                            <p className="mb-3 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Preview</p>
                            <InstagramPreview username={values.accountName} caption={values.caption ?? ""} media={previewMedia} reel={reel} />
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
