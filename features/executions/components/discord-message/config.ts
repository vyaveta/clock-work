import { DISCORD_MAX_CHARS, DISCORD_MAX_PARTS, DISCORD_NAME_MAX } from "@/features/chat/discord";
import { preview } from "@/features/chat/failure";
import { resultNameProblem, textOf } from "@/features/chat/rules";
import { isValidEndpoint } from "@/lib/url-utils";
import { HAS_VARIABLE } from "../for-each/config";

/** Send to Discord settings, shared by the dialog, the canvas card and the run. Written up in documentation/DISCORD_AND_SLACK_NODES.md. */
export type DiscordMessageData = {
    variableName: string
    /** The saved Discord webhook (a credential). Each one posts to a single channel. */
    credentialId: string
    message: string
    /** Shown as the sender instead of the webhook's own name. Empty keeps the webhook's name. */
    senderName: string
    /** A link to the sender's picture. Empty keeps the webhook's picture. */
    avatarUrl: string
    /** Lets "@everyone", "@here" and <@id> notify people. Off: they show, but nobody is pinged. */
    allowMentions: boolean
}

export const DEFAULT_DISCORD: DiscordMessageData = {
    variableName: "discord",
    credentialId: "",
    message: "",
    senderName: "",
    avatarUrl: "",
    allowMentions: false,
}

/** What can be typed in the message box, variables included: as much as five full messages. */
export const MAX_MESSAGE_SETTING = DISCORD_MAX_CHARS * DISCORD_MAX_PARTS

/** A step's saved settings, with anything missing or of the wrong kind replaced by the default. */
export function toDiscordData(raw: unknown): DiscordMessageData {
    const data = raw && typeof raw === "object" ? raw as Record<string, unknown> : {}
    return {
        variableName: textOf(data.variableName, DEFAULT_DISCORD.variableName),
        credentialId: textOf(data.credentialId),
        message: textOf(data.message),
        senderName: textOf(data.senderName),
        avatarUrl: textOf(data.avatarUrl).trim(),
        allowMentions: data.allowMentions === true,
    }
}

export type DiscordField = "variableName" | "credentialId" | "message" | "senderName" | "avatarUrl"

/** The first thing wrong with a step's settings, or null. Used by the dialog and by the run. */
export function discordProblem(data: DiscordMessageData): { field: DiscordField; message: string } | null {
    const problem = (field: DiscordField, message: string) => ({ field, message })
    const name = resultNameProblem(data.variableName)
    if (name) return problem("variableName", name)
    if (!data.credentialId) return problem("credentialId", "Choose the Discord webhook to send through.")
    if (!data.message.trim()) return problem("message", "Write the message, or insert a variable that holds it.")
    if (data.message.length > MAX_MESSAGE_SETTING) return problem("message", `Keep the message under ${MAX_MESSAGE_SETTING.toLocaleString()} characters.`)
    // A name or link made of variables is checked when the run fills it in.
    if (!HAS_VARIABLE.test(data.senderName) && data.senderName.trim().length > DISCORD_NAME_MAX) {
        return problem("senderName", `Discord allows ${DISCORD_NAME_MAX} characters in a name.`)
    }
    if (data.avatarUrl && !isValidEndpoint(data.avatarUrl)) return problem("avatarUrl", "Enter the picture's web address, starting with https://")
    return null
}

/** What later steps can read from the result. */
export const DISCORD_FIELDS: [path: string, description: string][] = [
    ["sent", "true when Discord took the message"],
    ["messageId", "Discord's ID of the message (the first, if it was sent in parts)"],
    ["channelId", "ID of the channel it was posted in"],
    ["parts", "How many messages it was sent as"],
]

/** The line under the step on the canvas. */
export const describeDiscord = (data: DiscordMessageData) => (discordProblem(data) ? "Double-click to set up" : preview(data.message))
