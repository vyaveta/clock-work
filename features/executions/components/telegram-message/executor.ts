import Handlebars from "handlebars"
import { NonRetriableError } from "inngest"
import { splitForDiscord as splitText } from "@/features/chat/discord"
import { clip } from "@/features/chat/failure"
import { deliver } from "@/features/chat/server/deliver"
import { attemptTelegram, loadTelegramToken } from "@/features/chat/server/telegram"
import {
    TELEGRAM_CAPTION_MAX, TELEGRAM_MAX_CHARS, TELEGRAM_MAX_PARTS, isLocalAddress, normalizeChat, telegramText, visibleLength,
    type TelegramDelivered,
} from "@/features/chat/telegram"
import { withNodeStatus } from "@/features/executions/lib/node-status"
import type { NodeExecutor, NodeExecutorParams, WorkflowContext } from "@/features/executions/types"
import { errorText, isWebUrl } from "@/features/meta/server/template"
import { telegramProblem, toTelegramData, type TelegramMessageData } from "./config"

type Params = NodeExecutorParams<Partial<TelegramMessageData>>

/**
 * Fills {{variables}} from earlier steps. For Telegram HTML the values are escaped, so a "<" in an AI
 * reply or a form answer cannot break the formatting; the tags the author wrote stay as they are.
 */
function render(template: string, context: WorkflowContext, escape: boolean) {
    if (!template) return ""
    try {
        return Handlebars.compile(template, { noEscape: !escape })(context).trim()
    } catch (error) {
        throw new NonRetriableError(`Send to Telegram: A {{variable}} in the step could not be read (${errorText(error, "unknown error")}).`, { cause: error })
    }
}

/**
 * Send to Telegram: sends a message, picture, file or video from a bot. Everything that can be checked is
 * checked before the first call, and a message is only tried again when Telegram said to slow down (so it
 * cannot be sent twice). See documentation/TELEGRAM_AND_WHATSAPP_NODES.md.
 */
export const telegramMessageExecutor: NodeExecutor<Partial<TelegramMessageData>> = (params) =>
    withNodeStatus(params.step, params.nodeId, "Could not send to Telegram", () => send(params))

async function send({ data, nodeId, workflowId, context, step, report }: Params) {
    const config = toTelegramData(data)
    // Bad settings won't get better on a retry.
    const problem = telegramProblem(config)
    if (problem) throw new NonRetriableError(`Send to Telegram: ${problem.message}`)

    const chatText = render(config.chatId, context, false)
    const chat = normalizeChat(chatText)
    if (!chat) {
        throw new NonRetriableError(chatText
            ? `Send to Telegram: "${clip(chatText, 40)}" is not a chat. Use its number (a group's starts with -), or a channel's @username.`
            : "Send to Telegram: The chat is empty: a variable in the chat setting had no value.")
    }

    let mediaUrl: string | undefined
    if (config.kind !== "text") {
        mediaUrl = render(config.mediaUrl, context, false)
        const word = config.kind === "photo" ? "picture" : config.kind === "video" ? "video" : "file"
        if (!mediaUrl) throw new NonRetriableError(`Send to Telegram: The link to the ${word} is empty: a variable in it had no value.`)
        if (!isWebUrl(mediaUrl)) throw new NonRetriableError(`Send to Telegram: "${clip(mediaUrl, 60)}" is not a web address for the ${word}.`)
        if (isLocalAddress(mediaUrl)) {
            throw new NonRetriableError(`Send to Telegram: Telegram fetches the ${word} from its link itself, so it cannot reach "${clip(mediaUrl, 60)}", an address on your own computer or network. Use a public link.`)
        }
    }

    const written = render(config.message, context, config.format === "html")
    if (config.kind === "text" && !written) {
        throw new NonRetriableError("Send to Telegram: The message is empty. Write the text, or insert a variable that holds it.")
    }

    // Text is cut into messages where it is too long (Telegram HTML cannot be: it would cut tags in two).
    const pieces = !written ? [] : config.kind === "text" && config.format !== "html" ? splitText(written, TELEGRAM_MAX_CHARS) : [written]
    if (pieces.length > TELEGRAM_MAX_PARTS) {
        throw new NonRetriableError(`Send to Telegram: The message is ${written.length.toLocaleString()} characters, which needs ${pieces.length} messages. Up to ${TELEGRAM_MAX_PARTS} are sent: shorten it.`)
    }
    const parts = pieces.length ? pieces.map((piece) => telegramText(piece, config.format)) : [{ text: "" } as ReturnType<typeof telegramText>]

    const limit = config.kind === "text" ? TELEGRAM_MAX_CHARS : TELEGRAM_CAPTION_MAX
    for (const part of parts) {
        const length = part.parseMode ? visibleLength(part.text) : [...part.text].length
        if (length > limit) {
            throw new NonRetriableError(config.kind === "text"
                ? `Send to Telegram: The message is ${length.toLocaleString()} characters; Telegram allows ${limit.toLocaleString()} in one message.`
                : `Send to Telegram: The caption is ${length.toLocaleString()} characters; Telegram allows ${limit.toLocaleString()} under a ${config.kind === "photo" ? "picture" : config.kind === "video" ? "video" : "file"}.`)
        }
    }

    // Recorded before sending, so a failed send still shows what was attempted.
    report?.({
        input: { chat, kind: config.kind, message: written || undefined, media: mediaUrl, format: config.format, silent: config.silent, parts: parts.length },
    })

    let first: TelegramDelivered | undefined
    for (const [index, part] of parts.entries()) {
        try {
            // The bot token is read inside the step and never returned from it: what a step returns is kept by Inngest.
            const delivered = await deliver<TelegramDelivered>(step, `telegram-send-${nodeId}${index ? `-part-${index + 1}` : ""}`, async () => {
                const token = await loadTelegramToken(workflowId, config.credentialId)
                return attemptTelegram(token, {
                    kind: config.kind,
                    chat,
                    text: part.text,
                    parseMode: part.parseMode,
                    mediaUrl,
                    silent: config.silent,
                    linkPreview: config.linkPreview,
                }, part.fallback)
            })
            first ??= delivered
        } catch (error) {
            if (index > 0 && error instanceof Error) {
                throw new NonRetriableError(`${error.message} The first ${index} of ${parts.length} parts were already sent.`, { cause: error })
            }
            throw error
        }
    }

    return {
        ...context,
        [config.variableName]: {
            sent: true,
            messageId: first?.messageId ?? null,
            chatId: first?.chatId ?? chat,
            chatName: first?.chatName ?? null,
            url: first?.url ?? null,
            parts: parts.length,
        },
    }
}
