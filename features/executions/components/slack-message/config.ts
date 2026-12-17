import { preview } from "@/features/chat/failure";
import { resultNameProblem, textOf } from "@/features/chat/rules";
import { SLACK_MAX_CHARS } from "@/features/chat/slack";

/** Send to Slack settings, shared by the dialog, the canvas card and the run. Written up in documentation/DISCORD_AND_SLACK_NODES.md. */
export type SlackMessageData = {
    variableName: string
    /** The saved Slack webhook (a credential). Each one posts to a single channel. */
    credentialId: string
    message: string
    /** Turns what an AI writes in Markdown (**bold**, [links](https://…)) into Slack's formatting. */
    markdown: boolean
    /** Lets <!channel>, <!here> and <@U123> notify people. Off: they show, but nobody is pinged. */
    allowMentions: boolean
}

export const DEFAULT_SLACK: SlackMessageData = {
    variableName: "slack",
    credentialId: "",
    message: "",
    markdown: true,
    allowMentions: false,
}

/** A step's saved settings, with anything missing or of the wrong kind replaced by the default. */
export function toSlackData(raw: unknown): SlackMessageData {
    const data = raw && typeof raw === "object" ? raw as Record<string, unknown> : {}
    return {
        variableName: textOf(data.variableName, DEFAULT_SLACK.variableName),
        credentialId: textOf(data.credentialId),
        message: textOf(data.message),
        // On unless it was switched off.
        markdown: data.markdown !== false,
        allowMentions: data.allowMentions === true,
    }
}

export type SlackField = "variableName" | "credentialId" | "message"

/** The first thing wrong with a step's settings, or null. Used by the dialog and by the run. */
export function slackProblem(data: SlackMessageData): { field: SlackField; message: string } | null {
    const problem = (field: SlackField, message: string) => ({ field, message })
    const name = resultNameProblem(data.variableName)
    if (name) return problem("variableName", name)
    if (!data.credentialId) return problem("credentialId", "Choose the Slack webhook to send through.")
    if (!data.message.trim()) return problem("message", "Write the message, or insert a variable that holds it.")
    if (data.message.length > SLACK_MAX_CHARS) return problem("message", `Keep the message under ${SLACK_MAX_CHARS.toLocaleString()} characters.`)
    return null
}

/** What later steps can read from the result. */
export const SLACK_FIELDS: [path: string, description: string][] = [
    ["sent", "true when Slack took the message"],
]

/** The line under the step on the canvas. */
export const describeSlack = (data: SlackMessageData) => (slackProblem(data) ? "Double-click to set up" : preview(data.message))
