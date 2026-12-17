"use client"

import { useState, type FormEvent } from "react"
import { CircleDollarSignIcon, ClockIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ChatPreview } from "@/features/chat/components/chat-preview"
import { WHATSAPP_CAPTION_MAX, WHATSAPP_MAX_PARAMS, WHATSAPP_TEXT_MAX, type WhatsAppKind } from "@/features/chat/whatsapp"
import { CredentialSelect } from "@/features/credentials/components/credential-select"
import type { VariableInfo } from "@/lib/workflow-variables"
import { Note, ResultVariable, Section, Segmented, ToggleRow, VariableChips, insertAtCursor, useLastTextField } from "../shared/fields"
import { AsideTitle, NodeDialog } from "../shared/node-dialog"
import { KIND_LABELS, WHATSAPP_FIELDS, whatsappProblem, type WhatsAppField, type WhatsAppMessageData } from "./config"

type Errors = Partial<Record<WhatsAppField, string>>

const KIND_OPTIONS = (Object.keys(KIND_LABELS) as WhatsAppKind[]).map((value) => ({ value, label: KIND_LABELS[value] }))
const VALUE_FIELD = /^value-(\d+)$/

export function WhatsAppMessageDialog({ open, onOpenChange, value, onSave, variables }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    value: WhatsAppMessageData
    onSave: (value: WhatsAppMessageData) => void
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

    const set = (changes: Partial<WhatsAppMessageData>) => {
        setForm((current) => ({ ...current, ...changes }))
        setErrors({})
    }

    const setTemplateValue = (index: number, text: string) => set({ templateValues: form.templateValues.map((item, at) => (at === index ? text : item)) })

    // A chip goes into the field used last, or the message.
    const insertVariable = (token: string) => {
        const element = lastField.current()
        const name = element?.name ?? ""
        const row = VALUE_FIELD.exec(name)
        if (row) {
            const index = Number(row[1])
            return setTemplateValue(index, insertAtCursor(element, form.templateValues[index] ?? "", token))
        }
        if (name === "to" || name === "mediaUrl" || name === "templateName" || name === "languageCode" || name === "fileName" || name === "message") {
            return set({ [name]: insertAtCursor(element, form[name], token) })
        }
        if (form.kind === "text" || form.kind === "image" || form.kind === "document") set({ message: insertAtCursor(null, form.message, token) })
    }

    const save = (event: FormEvent) => {
        event.preventDefault()
        const next: WhatsAppMessageData = {
            ...form,
            to: form.to.trim(),
            message: form.message.trim(),
            templateName: form.templateName.trim(),
            languageCode: form.languageCode.trim(),
            templateValues: form.templateValues.map((item) => item.trim()),
            mediaUrl: form.mediaUrl.trim(),
            fileName: form.fileName.trim(),
        }
        const problem = whatsappProblem(next)
        if (problem) return setErrors({ [problem.field]: problem.message })
        onSave(next)
        onOpenChange(false)
    }

    const media = form.kind === "image" || form.kind === "document"
    const mediaWord = form.kind === "image" ? "picture" : "document"

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon="/logos/whatsapp.svg"
            title="Send on WhatsApp"
            description="Sends a text, template, picture or document from your WhatsApp Business number."
            onSubmit={save}
            onFocusCapture={lastField.onFocusCapture}
            footer={<>Sent through Meta&apos;s WhatsApp Cloud API. Meta may bill your own account for some messages.</>}
            aside={(
                <>
                    <AsideTitle>Preview</AsideTitle>
                    <ChatPreview
                        service="whatsapp"
                        text={form.kind === "template" ? `Template ${form.templateName || "…"}${form.templateValues.length ? `: ${form.templateValues.join(" · ")}` : ""}` : form.message}
                        media={media ? mediaWord : undefined}
                    />
                    <p className="mt-2 text-xs text-muted-foreground">Highlighted words are variables. They are filled in when the workflow runs.</p>

                    <div className="mt-6">
                        <AsideTitle>How it works</AsideTitle>
                        <ul className="list-disc space-y-2 pl-4 text-xs text-muted-foreground">
                            <li>Messages come from your own WhatsApp Business phone number, through Meta&apos;s Cloud API. Clock Work adds nothing to the bill.</li>
                            <li>Free text, pictures and documents reach a person only within <span className="font-medium text-foreground">24 hours of their last message to you</span>. To start a conversation, send an approved <span className="font-medium text-foreground">template</span>.</li>
                            <li>A test number can only message the (up to 5) numbers added under API Setup in your Meta app.</li>
                            <li>&ldquo;sent&rdquo; means WhatsApp took the message for sending. It does not say the person has read it, or received it.</li>
                            <li>Nothing is sent twice: a message is only sent again when Meta says it did not take it.</li>
                        </ul>
                    </div>
                </>
            )}
        >
            <Section title="Where to send it" description="The WhatsApp account to send from, and the number to send to.">
                <CredentialSelect
                    type="WHATSAPP"
                    enabled={open}
                    value={form.credentialId}
                    onChange={(credentialId) => set({ credentialId })}
                    error={errors.credentialId ? { message: errors.credentialId } : undefined}
                />
                <Field data-invalid={!!errors.to}>
                    <FieldLabel htmlFor="whatsapp-to">Send to<span className="text-xs font-normal text-muted-foreground">Required</span></FieldLabel>
                    <Input
                        id="whatsapp-to"
                        name="to"
                        data-variables
                        value={form.to}
                        onChange={(event) => set({ to: event.target.value })}
                        placeholder="+91 98765 43210  or  {{form.phone}}"
                        inputMode="tel"
                        autoComplete="off"
                        spellCheck={false}
                        aria-invalid={!!errors.to}
                        className="font-mono"
                    />
                    {errors.to
                        ? <FieldError>{errors.to}</FieldError>
                        : <FieldDescription>The person&apos;s number with its country code. A +, spaces and dashes are fine.</FieldDescription>}
                </Field>
            </Section>

            <Section title="What to send">
                <Segmented value={form.kind} onChange={(kind) => set({ kind })} options={KIND_OPTIONS} label="What to send" className="w-full sm:w-auto" />

                {form.kind === "template" && (
                    <>
                        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
                            <Field data-invalid={!!errors.templateName}>
                                <FieldLabel htmlFor="whatsapp-template">Template name<span className="text-xs font-normal text-muted-foreground">Required</span></FieldLabel>
                                <Input
                                    id="whatsapp-template"
                                    name="templateName"
                                    data-variables
                                    value={form.templateName}
                                    onChange={(event) => set({ templateName: event.target.value })}
                                    placeholder="hello_world"
                                    autoComplete="off"
                                    spellCheck={false}
                                    aria-invalid={!!errors.templateName}
                                    className="font-mono"
                                />
                                {errors.templateName
                                    ? <FieldError>{errors.templateName}</FieldError>
                                    : <FieldDescription>As it is in WhatsApp Manager. <span className="font-mono">hello_world</span> comes with every new account.</FieldDescription>}
                            </Field>
                            <Field data-invalid={!!errors.languageCode}>
                                <FieldLabel htmlFor="whatsapp-language">Language</FieldLabel>
                                <Input
                                    id="whatsapp-language"
                                    name="languageCode"
                                    data-variables
                                    value={form.languageCode}
                                    onChange={(event) => set({ languageCode: event.target.value })}
                                    placeholder="en_US"
                                    autoComplete="off"
                                    spellCheck={false}
                                    aria-invalid={!!errors.languageCode}
                                    className="font-mono"
                                />
                                {errors.languageCode ? <FieldError>{errors.languageCode}</FieldError> : <FieldDescription>en, en_US, pt_BR…</FieldDescription>}
                            </Field>
                        </div>

                        <Field data-invalid={!!errors.templateValues}>
                            <FieldLabel>Values for the template<span className="text-xs font-normal text-muted-foreground">Optional</span></FieldLabel>
                            <div className="space-y-2">
                                {form.templateValues.map((item, index) => (
                                    <div key={index} className="flex items-center gap-2">
                                        <span className="w-9 shrink-0 text-center font-mono text-xs text-muted-foreground">{`{{${index + 1}}}`}</span>
                                        <Input
                                            name={`value-${index}`}
                                            data-variables
                                            value={item}
                                            onChange={(event) => setTemplateValue(index, event.target.value)}
                                            placeholder={index === 0 ? "{{form.name}}" : "Text for this placeholder"}
                                            aria-label={`Value for placeholder ${index + 1}`}
                                            aria-invalid={!!errors.templateValues}
                                        />
                                        <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0 text-muted-foreground" aria-label={`Remove value ${index + 1}`} onClick={() => set({ templateValues: form.templateValues.filter((_, at) => at !== index) })}>
                                            <Trash2Icon className="size-4" />
                                        </Button>
                                    </div>
                                ))}
                                {form.templateValues.length < WHATSAPP_MAX_PARAMS && (
                                    <Button type="button" variant="outline" size="sm" onClick={() => set({ templateValues: [...form.templateValues, ""] })}>
                                        <PlusIcon />Add a value
                                    </Button>
                                )}
                            </div>
                            {errors.templateValues
                                ? <FieldError>{errors.templateValues}</FieldError>
                                : <FieldDescription>One for each {"{{1}}"}, {"{{2}}"} … in the template&apos;s text, in order. Line breaks are turned into spaces, as WhatsApp requires.</FieldDescription>}
                        </Field>
                    </>
                )}

                {media && (
                    <>
                        <Field data-invalid={!!errors.mediaUrl}>
                            <FieldLabel htmlFor="whatsapp-media">Link to the {mediaWord}<span className="text-xs font-normal text-muted-foreground">Required</span></FieldLabel>
                            <Input
                                id="whatsapp-media"
                                name="mediaUrl"
                                data-variables
                                value={form.mediaUrl}
                                onChange={(event) => set({ mediaUrl: event.target.value })}
                                placeholder={form.kind === "image" ? "https://example.com/photo.jpg" : "https://example.com/invoice.pdf"}
                                autoComplete="off"
                                spellCheck={false}
                                aria-invalid={!!errors.mediaUrl}
                            />
                            {errors.mediaUrl
                                ? <FieldError>{errors.mediaUrl}</FieldError>
                                : (
                                    <FieldDescription>
                                        WhatsApp fetches it from this link, so it has to be public (not an address on your own computer).
                                        {form.kind === "image" ? " A JPEG or PNG, up to 5 MB." : " Up to 100 MB."}
                                    </FieldDescription>
                                )}
                        </Field>
                        {form.kind === "document" && (
                            <Field data-invalid={!!errors.fileName}>
                                <FieldLabel htmlFor="whatsapp-file-name">File name<span className="text-xs font-normal text-muted-foreground">Optional</span></FieldLabel>
                                <Input
                                    id="whatsapp-file-name"
                                    name="fileName"
                                    data-variables
                                    value={form.fileName}
                                    onChange={(event) => set({ fileName: event.target.value })}
                                    placeholder="Invoice.pdf"
                                    autoComplete="off"
                                    aria-invalid={!!errors.fileName}
                                />
                                {errors.fileName ? <FieldError>{errors.fileName}</FieldError> : <FieldDescription>What the document is called when it is opened. Leave empty to use the name in its link.</FieldDescription>}
                            </Field>
                        )}
                    </>
                )}

                {form.kind !== "template" && (
                    <Field data-invalid={!!errors.message}>
                        <FieldLabel htmlFor="whatsapp-message">{media ? "Caption" : "Message"}{media && <span className="text-xs font-normal text-muted-foreground">Optional</span>}</FieldLabel>
                        <Textarea
                            id="whatsapp-message"
                            name="message"
                            data-variables
                            value={form.message}
                            onChange={(event) => set({ message: event.target.value })}
                            rows={media ? 3 : 5}
                            className="max-h-72"
                            placeholder="Hi {{form.name}}, thanks for your order."
                            aria-invalid={!!errors.message}
                        />
                        {errors.message
                            ? <FieldError>{errors.message}</FieldError>
                            : (
                                <FieldDescription>
                                    {media ? <>A caption holds up to {WHATSAPP_CAPTION_MAX.toLocaleString()} characters. </> : <>One message holds up to {WHATSAPP_TEXT_MAX.toLocaleString()} characters. </>}
                                    WhatsApp shows *bold*, _italics_, ~strikethrough~ and ```code```.
                                </FieldDescription>
                            )}
                    </Field>
                )}
                <VariableChips variables={variables} onInsert={insertVariable} />

                {form.kind !== "template" && (
                    <Note icon={ClockIcon} tone="warning">
                        Only works for a person who wrote to this number in the last 24 hours. For anyone else, WhatsApp refuses it: use a template.
                    </Note>
                )}
            </Section>

            {form.kind === "text" && (
                <ToggleRow checked={form.linkPreview} onChange={(linkPreview) => set({ linkPreview })} title="Show a preview of links">
                    WhatsApp adds a card with the page&apos;s title and picture under a message that has a link.
                </ToggleRow>
            )}

            <Note icon={CircleDollarSignIcon}>
                Meta bills your own WhatsApp Business account for some messages, mostly templates, and decides which. Clock Work adds no charge. A test number is for trying this out.
            </Note>

            <ResultVariable
                id="whatsapp-variable"
                value={form.variableName}
                onChange={(variableName) => set({ variableName })}
                error={errors.variableName}
                fallback="whatsapp"
                outputs={WHATSAPP_FIELDS}
            />
        </NodeDialog>
    )
}
