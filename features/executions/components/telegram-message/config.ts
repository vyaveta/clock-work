import { preview } from "@/features/chat/failure"
import { resultNameProblem, textOf } from "@/features/chat/rules"
import {
    TELEGRAM_CAPTION_MAX, TELEGRAM_FORMATS, TELEGRAM_KINDS, TELEGRAM_MAX_CHARS, TELEGRAM_MAX_PARTS, isLocalAddress, normalizeChat,
    type TelegramFormat, type TelegramKind,
} from "@/features/chat/telegram"
import { isValidEndpoint } from "@/lib/url-utils"
import { HAS_VARIABLE } from "../for-each/config"

/** Send to Telegram settings, shared by the dialog, the canvas card and the run. Written up in documentation/TELEGRAM_AND_WHATSAPP_NODES.md. */
export type TelegramMessageData = {
    variableName: string
    /** The saved Telegram bot (a credential). */
    credentialId: string
    /** Where to send it: a person's or group's number, or a channel's @username. May hold {{variables}}. */
    chatId: string
    kind: TelegramKind
    /** The message; for a picture, file or video, its caption. */
    message: string
    /** The link to the picture, file or video. */
    mediaUrl: string
    format: TelegramFormat
    /** Delivered without a sound. */
    silent: boolean
    /** Show the preview of a link in the text. */
    linkPreview: boolean
}

export const DEFAULT_TELEGRAM: TelegramMessageData = {
    variableName: "telegram",
    credentialId: "",
    chatId: "",
    kind: "text",
    message: "",
    mediaUrl: "",
    format: "plain",
    silent: false,
    linkPreview: true,
}

export const KIND_LABELS: Record<TelegramKind, string> = { text: "Text", photo: "Picture", document: "File", video: "Video" }
export const FORMAT_LABELS: Record<TelegramFormat, string> = { plain: "Plain text", markdown: "Markdown (what AI writes)", html: "Telegram HTML" }

/** What can be typed in the message box, variables included: as much as five full messages. */
export const MAX_MESSAGE_SETTING = TELEGRAM_MAX_CHARS * TELEGRAM_MAX_PARTS

/** A step's saved settings, with anything missing or of the wrong kind replaced by the default. */
export function toTelegramData(raw: unknown): TelegramMessageData {
    const data = raw && typeof raw === "object" ? raw as Record<string, unknown> : {}
    return {
        variableName: textOf(data.variableName, DEFAULT_TELEGRAM.variableName),
        credentialId: textOf(data.credentialId),
        chatId: textOf(data.chatId).trim(),
        kind: TELEGRAM_KINDS.find((kind) => kind === data.kind) ?? DEFAULT_TELEGRAM.kind,
        message: textOf(data.message),
        mediaUrl: textOf(data.mediaUrl).trim(),
        format: TELEGRAM_FORMATS.find((format) => format === data.format) ?? DEFAULT_TELEGRAM.format,
        silent: data.silent === true,
        linkPreview: data.linkPreview !== false,
    }
}

export type TelegramField = "variableName" | "credentialId" | "chatId" | "message" | "mediaUrl"

/** The first thing wrong with a step's settings, or null. Used by the dialog and by the run. */
export function telegramProblem(data: TelegramMessageData): { field: TelegramField; message: string } | null {
    const problem = (field: TelegramField, message: string) => ({ field, message })
    const name = resultNameProblem(data.variableName)
    if (name) return problem("variableName", name)
    if (!data.credentialId) return problem("credentialId", "Choose the Telegram bot to send through.")

    // A chat or link made of variables is checked when the run fills it in.
    if (!data.chatId.trim()) return problem("chatId", "Enter the chat to send to: a number, or a channel's @username.")
    if (!HAS_VARIABLE.test(data.chatId) && !normalizeChat(data.chatId)) {
        return problem("chatId", "That is not a chat. Use its number (a group's starts with -), or a channel's @username. A person's @username does not work: use their number.")
    }

    if (data.kind !== "text") {
        const word = data.kind === "photo" ? "picture" : data.kind === "video" ? "video" : "file"
        if (!data.mediaUrl) return problem("mediaUrl", `Enter the link to the ${word}.`)
        if (!isValidEndpoint(data.mediaUrl)) return problem("mediaUrl", `Enter the ${word}'s web address, starting with https://`)
        if (!HAS_VARIABLE.test(data.mediaUrl) && isLocalAddress(data.mediaUrl)) {
            return problem("mediaUrl", "Telegram fetches this link itself, so it cannot be an address on your own computer or network. Use a public link.")
        }
        if (!HAS_VARIABLE.test(data.message) && data.message.trim().length > TELEGRAM_CAPTION_MAX) {
            return problem("message", `A caption holds up to ${TELEGRAM_CAPTION_MAX.toLocaleString()} characters.`)
        }
    } else {
        if (!data.message.trim()) return problem("message", "Write the message, or insert a variable that holds it.")
        if (data.message.length > MAX_MESSAGE_SETTING) return problem("message", `Keep the message under ${MAX_MESSAGE_SETTING.toLocaleString()} characters.`)
        // Telegram HTML cannot be cut into several messages without breaking its tags.
        if (data.format === "html" && !HAS_VARIABLE.test(data.message) && data.message.trim().length > TELEGRAM_MAX_CHARS) {
            return problem("message", `Telegram HTML is sent as one message, which holds up to ${TELEGRAM_MAX_CHARS.toLocaleString()} characters.`)
        }
    }
    return null
}

/** What later steps can read from the result. */
export const TELEGRAM_FIELDS: [path: string, description: string][] = [
    ["sent", "true when Telegram took the message"],
    ["messageId", "Telegram's number for the message (the first, if it was sent in parts)"],
    ["chatId", "The number of the chat it was sent to"],
    ["chatName", "The chat's title, @username or the person's name"],
    ["url", "A link to the message, when the chat is a public channel or group"],
    ["parts", "How many messages it was sent as"],
]

/** The line under the step on the canvas. */
export const describeTelegram = (data: TelegramMessageData) =>
    telegramProblem(data) ? "Double-click to set up" : data.message.trim() ? preview(data.message) : `Send a ${KIND_LABELS[data.kind].toLowerCase()}`
