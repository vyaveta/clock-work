import { preview } from "@/features/chat/failure"
import { resultNameProblem, textOf } from "@/features/chat/rules"
import { SMS_TEXT_MAX, addOptOut, normalizeSmsNumber, parseCountryCode } from "@/features/chat/sms"
import { HAS_VARIABLE } from "../for-each/config"

/** Send SMS settings, shared by the dialog, the canvas card and the run. Written up in documentation/SMS_NODE.md. */
export type SmsMessageData = {
    variableName: string
    /** The saved Twilio account (a credential): its Account SID, Auth Token and the sender texts come from. */
    credentialId: string
    /** Who to send it to: a phone number with its country code. May hold {{variables}}. */
    to: string
    /** The text. May hold {{variables}}. */
    message: string
    /** The country code put in front of a number written without a + (or 00): "+91". Empty means such a number is refused. */
    countryCode: string
    /** End every text with "Reply STOP to opt out." */
    optOut: boolean
}

export const DEFAULT_SMS: SmsMessageData = {
    variableName: "sms",
    credentialId: "",
    to: "",
    message: "",
    countryCode: "",
    optOut: false,
}

/** A step's saved settings, with anything missing or of the wrong kind replaced by the default. */
export function toSmsData(raw: unknown): SmsMessageData {
    const data = raw && typeof raw === "object" ? raw as Record<string, unknown> : {}
    return {
        variableName: textOf(data.variableName, DEFAULT_SMS.variableName),
        credentialId: textOf(data.credentialId),
        to: textOf(data.to).trim(),
        message: textOf(data.message),
        countryCode: textOf(data.countryCode).trim(),
        optOut: data.optOut === true,
    }
}

export type SmsField = "variableName" | "credentialId" | "to" | "message" | "countryCode"

/** The first thing wrong with a step's settings, or null. Used by the dialog and by the run. */
export function smsProblem(data: SmsMessageData): { field: SmsField; message: string } | null {
    const problem = (field: SmsField, message: string) => ({ field, message })
    const name = resultNameProblem(data.variableName)
    if (name) return problem("variableName", name)
    if (!data.credentialId) return problem("credentialId", "Choose the Twilio account to send through.")

    if (data.countryCode && !parseCountryCode(data.countryCode)) {
        return problem("countryCode", "A country code is a + and one to three digits, like +91 or +1.")
    }
    // A number made of variables is checked when the run fills it in.
    if (!data.to.trim()) return problem("to", "Enter the number to send to, with its country code.")
    if (!HAS_VARIABLE.test(data.to) && !normalizeSmsNumber(data.to, data.countryCode)) {
        return problem("to", data.countryCode
            ? "That is not a phone number. Write it with its country code, like +91 98765 43210."
            : "That is not a phone number. Write it with its country code and a +, like +91 98765 43210, or set the country code below for numbers without one.")
    }

    if (!data.message.trim()) return problem("message", "Write the text, or insert a variable that holds it.")
    if (!HAS_VARIABLE.test(data.message) && addOptOut(data.message.trim(), data.optOut).length > SMS_TEXT_MAX) {
        return problem("message", `Twilio allows ${SMS_TEXT_MAX.toLocaleString()} characters in one text.`)
    }
    return null
}

/** What later steps can read from the result. */
export const SMS_FIELDS: [path: string, description: string][] = [
    ["sent", "true when Twilio took the text for sending. It is not a delivery report."],
    ["sid", "Twilio's ID of the text (it starts with SM): look it up in Twilio's message log"],
    ["status", "\"queued\" when Twilio took it for sending"],
    ["to", "The number it was sent to, in international form"],
    ["from", "The number or name it was sent from (empty for a Messaging Service until it picks one)"],
    ["segments", "How many parts it was sent as: Twilio bills each part"],
]

/** The line under the step on the canvas. */
export const describeSms = (data: SmsMessageData) => (smsProblem(data) ? "Double-click to set up" : preview(data.message))
