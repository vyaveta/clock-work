"use client"

import { useState, type FormEvent } from "react"
import { SearchIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { ChatPreview } from "@/features/chat/components/chat-preview"
import { TELEGRAM_CAPTION_MAX, TELEGRAM_LINK_LIMITS, TELEGRAM_MAX_CHARS, TELEGRAM_MAX_PARTS, type TelegramFormat, type TelegramKind } from "@/features/chat/telegram"
import { CredentialSelect } from "@/features/credentials/components/credential-select"
import { useFindTelegramChats } from "@/features/credentials/hooks/use-credentials"
import type { VariableInfo } from "@/lib/workflow-variables"
import { Note, ResultVariable, Section, Segmented, ToggleRow, VariableChips, insertAtCursor, useLastTextField } from "../shared/fields"
import { AsideTitle, NodeDialog } from "../shared/node-dialog"
import { FORMAT_LABELS, KIND_LABELS, TELEGRAM_FIELDS, telegramProblem, type TelegramField, type TelegramMessageData } from "./config"

type Errors = Partial<Record<TelegramField, string>>
type TextField = "message" | "chatId" | "mediaUrl"

const KIND_OPTIONS = (Object.keys(KIND_LABELS) as TelegramKind[]).map((value) => ({ value, label: KIND_LABELS[value] }))
const FORMAT_OPTIONS = (["plain", "markdown", "html"] as TelegramFormat[]).map((value) => ({ value, label: value === "plain" ? "Plain" : value === "markdown" ? "Markdown" : "HTML" }))

const FORMAT_HELP: Record<TelegramFormat, string> = {
    plain: "Sent exactly as written. Nothing in it is read as formatting, so it is the safe choice for text from outside.",
    markdown: "**bold**, *italics*, `code`, [links](https://…), lists and # headings are turned into Telegram's formatting. Made for what an AI writes.",
    html: "Write Telegram's tags yourself: <b>bold</b>, <i>italics</i>, <code>code</code>, <a href=\"…\">link</a>. The values of variables are made safe.",
}

const CHAT_TYPES: Record<string, string> = { private: "Person", group: "Group", supergroup: "Group", channel: "Channel" }

/** Lists the chats that wrote to the bot lately, so nobody has to dig a chat number out of Telegram. */
function FindChats({ credentialId, onPick }: { credentialId: string; onPick: (chatId: string) => void }) {
    const find = useFindTelegramChats()
    const chats = find.data?.chats

    return (
        <div className="space-y-2">
            <Button type="button" variant="outline" size="sm" disabled={!credentialId || find.isPending} onClick={() => find.mutate({ id: credentialId })}>
                {find.isPending ? <Spinner /> : <SearchIcon />}
                Find my chats
            </Button>
            {!credentialId && <p className="text-xs text-muted-foreground">Choose the bot first.</p>}
            {chats && (chats.length
                ? (
                    <div data-pika="private" className="flex flex-wrap gap-1.5">
                        {chats.map((chat) => (
                            <button
                                key={chat.id}
                                type="button"
                                onClick={() => onPick(chat.id)}
                                className="inline-flex max-w-full items-center gap-1.5 rounded-lg border bg-background px-2 py-1 text-left text-xs transition-colors hover:border-foreground/30 hover:bg-muted/50"
                            >
                                <span className="truncate font-medium">{chat.name}</span>
                                <span className="shrink-0 text-muted-foreground">{CHAT_TYPES[chat.type] ?? chat.type}</span>
                                <span className="shrink-0 font-mono text-muted-foreground">{chat.id}</span>
                            </button>
                        ))}
                    </div>
                )
                : (
                    <p className="text-xs text-muted-foreground">
                        No chats yet. Open your bot in Telegram and press Start (or add it to the group or channel and write a message there), then try again.
                    </p>
                ))}
        </div>
    )
}

export function TelegramMessageDialog({ open, onOpenChange, value, onSave, variables }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    value: TelegramMessageData
    onSave: (value: TelegramMessageData) => void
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

    const set = (changes: Partial<TelegramMessageData>) => {
        setForm((current) => ({ ...current, ...changes }))
        setErrors({})
    }

    // A chip goes into the field used last, or the message.
    const insertVariable = (token: string) => {
        const element = lastField.current()
        const named = element?.name as TextField | undefined
        const field: TextField = named === "chatId" || named === "mediaUrl" || named === "message" ? named : "message"
        set({ [field]: insertAtCursor(element, form[field], token) })
    }

    const save = (event: FormEvent) => {
        event.preventDefault()
        const next: TelegramMessageData = { ...form, chatId: form.chatId.trim(), mediaUrl: form.mediaUrl.trim(), message: form.message.trim() }
        const problem = telegramProblem(next)
        if (problem) return setErrors({ [problem.field]: problem.message })
        onSave(next)
        onOpenChange(false)
    }

    const media = form.kind !== "text"
    const mediaWord = form.kind === "photo" ? "picture" : form.kind === "video" ? "video" : "file"
    // Only when no variable is in it can the length be known before the run.
    const known = !/\{\{[^}]+\}\}/.test(form.message)
    const parts = known && !media && form.format !== "html" ? Math.ceil(form.message.trim().length / TELEGRAM_MAX_CHARS) : 0

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon="/logos/telegram.svg"
            title="Send to Telegram"
            description="Sends a message, picture, file or video from your Telegram bot."
            onSubmit={save}
            onFocusCapture={lastField.onFocusCapture}
            footer={<>Telegram is free to use. Over {TELEGRAM_MAX_CHARS.toLocaleString()} characters, a text is sent as several messages.</>}
            aside={(
                <>
                    <AsideTitle>Preview</AsideTitle>
                    <ChatPreview service="telegram" text={form.message} media={media ? mediaWord : undefined} />
                    <p className="mt-2 text-xs text-muted-foreground">Highlighted words are variables. They are filled in when the workflow runs.</p>

                    <div className="mt-6">
                        <AsideTitle>How it works</AsideTitle>
                        <ul className="list-disc space-y-2 pl-4 text-xs text-muted-foreground">
                            <li>A bot is made for free by chatting with <span className="font-medium text-foreground">@BotFather</span> in Telegram. It gives you the token to save under Credentials.</li>
                            <li>A bot can only write to a person who has opened it and pressed <span className="font-medium text-foreground">Start</span>, or to a group or channel it was added to (a channel needs it as an admin).</li>
                            <li>Inside For each, one message goes out per item. Telegram allows about one message a second to the same chat; if it says to slow down, the step waits and tries again.</li>
                            <li>Nothing is sent twice: a message is only sent again when Telegram says it did not take it.</li>
                        </ul>
                    </div>
                </>
            )}
        >
            <Section title="Where to send it" description="The bot to send from, and the chat to send to.">
                <CredentialSelect
                    type="TELEGRAM_BOT"
                    enabled={open}
                    value={form.credentialId}
                    onChange={(credentialId) => set({ credentialId })}
                    error={errors.credentialId ? { message: errors.credentialId } : undefined}
                />
                <Field data-invalid={!!errors.chatId}>
                    <FieldLabel htmlFor="telegram-chat">Chat<span className="text-xs font-normal text-muted-foreground">Required</span></FieldLabel>
                    <Input
                        id="telegram-chat"
                        name="chatId"
                        data-variables
                        value={form.chatId}
                        onChange={(event) => set({ chatId: event.target.value })}
                        placeholder="123456789  or  @mychannel"
                        autoComplete="off"
                        spellCheck={false}
                        aria-invalid={!!errors.chatId}
                        className="font-mono"
                    />
                    {errors.chatId
                        ? <FieldError>{errors.chatId}</FieldError>
                        : <FieldDescription>A person&apos;s or group&apos;s number (a group&apos;s starts with -), or a channel&apos;s @username.</FieldDescription>}
                </Field>
                <FindChats credentialId={form.credentialId} onPick={(chatId) => set({ chatId })} />
            </Section>

            <Section title="What to send">
                <Segmented value={form.kind} onChange={(kind) => set({ kind })} options={KIND_OPTIONS} label="What to send" className="w-full sm:w-auto" />

                {media && (
                    <Field data-invalid={!!errors.mediaUrl}>
                        <FieldLabel htmlFor="telegram-media">Link to the {mediaWord}<span className="text-xs font-normal text-muted-foreground">Required</span></FieldLabel>
                        <Input
                            id="telegram-media"
                            name="mediaUrl"
                            data-variables
                            value={form.mediaUrl}
                            onChange={(event) => set({ mediaUrl: event.target.value })}
                            placeholder={form.kind === "photo" ? "https://example.com/photo.jpg" : form.kind === "video" ? "https://example.com/clip.mp4" : "https://example.com/report.pdf"}
                            autoComplete="off"
                            spellCheck={false}
                            aria-invalid={!!errors.mediaUrl}
                        />
                        {errors.mediaUrl
                            ? <FieldError>{errors.mediaUrl}</FieldError>
                            : (
                                <FieldDescription>
                                    Telegram fetches it from this link, so it has to be public (not an address on your own computer): up to {TELEGRAM_LINK_LIMITS[form.kind as "photo" | "document" | "video"]}.
                                </FieldDescription>
                            )}
                    </Field>
                )}

                <Field data-invalid={!!errors.message}>
                    <FieldLabel htmlFor="telegram-message">{media ? "Caption" : "Message"}{media && <span className="text-xs font-normal text-muted-foreground">Optional</span>}</FieldLabel>
                    <Textarea
                        id="telegram-message"
                        name="message"
                        data-variables
                        value={form.message}
                        onChange={(event) => set({ message: event.target.value })}
                        rows={media ? 3 : 5}
                        className="max-h-72"
                        placeholder="New job: {{job.title}} at {{job.company}}"
                        aria-invalid={!!errors.message}
                    />
                    {errors.message
                        ? <FieldError>{errors.message}</FieldError>
                        : (
                            <FieldDescription>
                                {media
                                    ? <>A caption holds up to {TELEGRAM_CAPTION_MAX.toLocaleString()} characters.</>
                                    : <>One message holds up to {TELEGRAM_MAX_CHARS.toLocaleString()} characters.</>}
                                {parts > 1 && <> This one is sent as {parts} messages{parts > TELEGRAM_MAX_PARTS ? `, more than the ${TELEGRAM_MAX_PARTS} allowed` : ""}.</>}
                            </FieldDescription>
                        )}
                </Field>
                <VariableChips variables={variables} onInsert={insertVariable} />

                <div className="space-y-1.5">
                    <p className="text-sm font-medium">How the text is read</p>
                    <Segmented value={form.format} onChange={(format) => set({ format })} options={FORMAT_OPTIONS} label="How the text is read" />
                    <p className="text-xs text-muted-foreground">{FORMAT_LABELS[form.format]}: {FORMAT_HELP[form.format]}</p>
                </div>
            </Section>

            {!media && (
                <ToggleRow checked={form.linkPreview} onChange={(linkPreview) => set({ linkPreview })} title="Show a preview of links">
                    Telegram adds a card with the page&apos;s title and picture under a message that has a link. Turn it off for a plainer message.
                </ToggleRow>
            )}
            <ToggleRow checked={form.silent} onChange={(silent) => set({ silent })} title="Send without a sound">
                The message arrives quietly: the person gets no notification sound or vibration.
            </ToggleRow>

            {form.credentialId && !form.chatId.trim() && (
                <Note tone="muted">A chat is needed to send. Use <span className="font-medium text-foreground">Find my chats</span> to pick one that has written to your bot.</Note>
            )}

            <ResultVariable
                id="telegram-variable"
                value={form.variableName}
                onChange={(variableName) => set({ variableName })}
                error={errors.variableName}
                fallback="telegram"
                outputs={TELEGRAM_FIELDS}
            />
        </NodeDialog>
    )
}
