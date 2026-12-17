import { preview } from "@/features/chat/failure"
import { resultNameProblem, textOf } from "@/features/chat/rules"
import { isLocalAddress } from "@/features/chat/telegram"
import {
    LANGUAGE_PATTERN, TEMPLATE_NAME_PATTERN, WHATSAPP_CAPTION_MAX, WHATSAPP_KINDS, WHATSAPP_MAX_PARAMS, WHATSAPP_PARAM_MAX, WHATSAPP_TEXT_MAX,
    normalizePhone, type WhatsAppKind,
} from "@/features/chat/whatsapp"
import { isValidEndpoint } from "@/lib/url-utils"
import { HAS_VARIABLE } from "../for-each/config"

/** Send on WhatsApp settings, shared by the dialog, the canvas card and the run. Written up in documentation/TELEGRAM_AND_WHATSAPP_NODES.md. */
export type WhatsAppMessageData = {
    variableName: string
    /** The saved WhatsApp account (a credential): an access token and the business phone number messages are sent from. */
    credentialId: string
    /** Who to send it to: a phone number with its country code. May hold {{variables}}. */
    to: string
    kind: WhatsAppKind
    /** The text; for a picture or document, its caption. */
    message: string
    /** A template's name, as it is in WhatsApp Manager. */
    templateName: string
    /** A template's language code: "en_US". */
    languageCode: string
    /** The values for the template's {{1}}, {{2}} … in order. */
    templateValues: string[]
    /** The link to the picture or document. */
    mediaUrl: string
    /** What a document is called when it is opened. Empty keeps the name in its link. */
    fileName: string
    /** Show the preview of a link in the text. */
    linkPreview: boolean
}

export const DEFAULT_WHATSAPP: WhatsAppMessageData = {
    variableName: "whatsapp",
    credentialId: "",
    to: "",
    kind: "text",
    message: "",
    templateName: "",
    languageCode: "en_US",
    templateValues: [],
    mediaUrl: "",
    fileName: "",
    linkPreview: false,
}

export const KIND_LABELS: Record<WhatsAppKind, string> = { text: "Text", template: "Template", image: "Picture", document: "Document" }

/** A step's saved settings, with anything missing or of the wrong kind replaced by the default. */
export function toWhatsAppData(raw: unknown): WhatsAppMessageData {
    const data = raw && typeof raw === "object" ? raw as Record<string, unknown> : {}
    return {
        variableName: textOf(data.variableName, DEFAULT_WHATSAPP.variableName),
        credentialId: textOf(data.credentialId),
        to: textOf(data.to).trim(),
        kind: WHATSAPP_KINDS.find((kind) => kind === data.kind) ?? DEFAULT_WHATSAPP.kind,
        message: textOf(data.message),
        templateName: textOf(data.templateName).trim(),
        languageCode: textOf(data.languageCode, DEFAULT_WHATSAPP.languageCode).trim(),
        templateValues: Array.isArray(data.templateValues) ? data.templateValues.filter((value): value is string => typeof value === "string").slice(0, WHATSAPP_MAX_PARAMS) : [],
        mediaUrl: textOf(data.mediaUrl).trim(),
        fileName: textOf(data.fileName).trim(),
        linkPreview: data.linkPreview === true,
    }
}

export type WhatsAppField = "variableName" | "credentialId" | "to" | "message" | "templateName" | "languageCode" | "templateValues" | "mediaUrl" | "fileName"

/** The first thing wrong with a step's settings, or null. Used by the dialog and by the run. */
export function whatsappProblem(data: WhatsAppMessageData): { field: WhatsAppField; message: string } | null {
    const problem = (field: WhatsAppField, message: string) => ({ field, message })
    const name = resultNameProblem(data.variableName)
    if (name) return problem("variableName", name)
    if (!data.credentialId) return problem("credentialId", "Choose the WhatsApp account to send through.")

    // A number or link made of variables is checked when the run fills it in.
    if (!data.to.trim()) return problem("to", "Enter the number to send to, with its country code.")
    if (!HAS_VARIABLE.test(data.to) && !normalizePhone(data.to)) {
        return problem("to", "That is not a phone number. Write it with its country code, like +91 98765 43210 (a number that starts with 0 has none).")
    }

    switch (data.kind) {
        case "text":
            if (!data.message.trim()) return problem("message", "Write the message, or insert a variable that holds it.")
            if (!HAS_VARIABLE.test(data.message) && data.message.trim().length > WHATSAPP_TEXT_MAX) {
                return problem("message", `WhatsApp allows ${WHATSAPP_TEXT_MAX.toLocaleString()} characters in one message.`)
            }
            break
        case "template":
            if (!data.templateName) return problem("templateName", "Enter the template's name, as it is in WhatsApp Manager.")
            if (!HAS_VARIABLE.test(data.templateName) && !TEMPLATE_NAME_PATTERN.test(data.templateName)) {
                return problem("templateName", "A template's name has lowercase letters, numbers and underscores only, like order_update.")
            }
            if (!data.languageCode) return problem("languageCode", "Enter the template's language code, like en_US.")
            if (!HAS_VARIABLE.test(data.languageCode) && !LANGUAGE_PATTERN.test(data.languageCode)) {
                return problem("languageCode", "A language code looks like en, en_US or pt_BR.")
            }
            if (data.templateValues.length > WHATSAPP_MAX_PARAMS) return problem("templateValues", `A template takes up to ${WHATSAPP_MAX_PARAMS} values.`)
            for (const [index, value] of data.templateValues.entries()) {
                if (!value.trim()) return problem("templateValues", `Value ${index + 1} is empty. Fill it in, or remove it.`)
                if (!HAS_VARIABLE.test(value) && value.length > WHATSAPP_PARAM_MAX) return problem("templateValues", `Value ${index + 1} is longer than ${WHATSAPP_PARAM_MAX.toLocaleString()} characters.`)
            }
            break
        case "image":
        case "document": {
            const word = data.kind === "image" ? "picture" : "document"
            if (!data.mediaUrl) return problem("mediaUrl", `Enter the link to the ${word}.`)
            if (!isValidEndpoint(data.mediaUrl)) return problem("mediaUrl", `Enter the ${word}'s web address, starting with https://`)
            if (!HAS_VARIABLE.test(data.mediaUrl) && isLocalAddress(data.mediaUrl)) {
                return problem("mediaUrl", "WhatsApp fetches this link itself, so it cannot be an address on your own computer or network. Use a public link.")
            }
            if (!HAS_VARIABLE.test(data.message) && data.message.trim().length > WHATSAPP_CAPTION_MAX) {
                return problem("message", `A caption holds up to ${WHATSAPP_CAPTION_MAX.toLocaleString()} characters.`)
            }
            if (data.fileName.length > 240) return problem("fileName", "Keep the file name under 240 characters.")
            break
        }
    }
    return null
}

/** What later steps can read from the result. */
export const WHATSAPP_FIELDS: [path: string, description: string][] = [
    ["sent", "true when WhatsApp took the message for sending. It is not a delivery report."],
    ["messageId", "WhatsApp's ID of the message"],
    ["to", "The number it was sent to, as WhatsApp knows it"],
    ["status", "\"accepted\" when WhatsApp took it for sending"],
]

/** The line under the step on the canvas. */
export const describeWhatsApp = (data: WhatsAppMessageData) =>
    whatsappProblem(data)
        ? "Double-click to set up"
        : data.kind === "template" ? `Template ${preview(data.templateName, 30)}`
            : data.message.trim() ? preview(data.message) : `Send a ${data.kind === "image" ? "picture" : "document"}`
