import Handlebars from "handlebars"
import { NonRetriableError } from "inngest"
import { clip } from "@/features/chat/failure"
import { deliver } from "@/features/chat/server/deliver"
import { attemptWhatsApp, loadWhatsApp } from "@/features/chat/server/whatsapp"
import { isLocalAddress } from "@/features/chat/telegram"
import {
    LANGUAGE_PATTERN, TEMPLATE_NAME_PATTERN, WHATSAPP_CAPTION_MAX, WHATSAPP_PARAM_MAX, WHATSAPP_TEXT_MAX, normalizePhone, templateValue,
    type WhatsAppDelivered,
} from "@/features/chat/whatsapp"
import { withNodeStatus } from "@/features/executions/lib/node-status"
import type { NodeExecutor, NodeExecutorParams, WorkflowContext } from "@/features/executions/types"
import { errorText, isWebUrl } from "@/features/meta/server/template"
import { toWhatsAppData, whatsappProblem, type WhatsAppMessageData } from "./config"

type Params = NodeExecutorParams<Partial<WhatsAppMessageData>>

/** Fills {{variables}} from earlier steps. Text is not HTML-escaped: it goes to WhatsApp as plain text. */
function render(template: string, context: WorkflowContext) {
    if (!template) return ""
    try {
        return Handlebars.compile(template, { noEscape: true })(context).trim()
    } catch (error) {
        throw new NonRetriableError(`Send on WhatsApp: A {{variable}} in the step could not be read (${errorText(error, "unknown error")}).`, { cause: error })
    }
}

/**
 * Send on WhatsApp: sends a text, template, picture or document from a WhatsApp Business phone number, through
 * Meta's WhatsApp Cloud API. Everything that can be checked is checked before the call, and a message is only
 * tried again when Meta said to slow down (so it cannot be sent twice). See documentation/TELEGRAM_AND_WHATSAPP_NODES.md.
 */
export const whatsappMessageExecutor: NodeExecutor<Partial<WhatsAppMessageData>> = (params) =>
    withNodeStatus(params.step, params.nodeId, "Could not send on WhatsApp", () => send(params))

async function send({ data, nodeId, workflowId, context, step, report }: Params) {
    const config = toWhatsAppData(data)
    // Bad settings won't get better on a retry.
    const problem = whatsappProblem(config)
    if (problem) throw new NonRetriableError(`Send on WhatsApp: ${problem.message}`)

    const toText = render(config.to, context)
    const to = normalizePhone(toText)
    if (!to) {
        throw new NonRetriableError(toText
            ? `Send on WhatsApp: "${clip(toText, 30)}" is not a phone number. Write it with its country code, like +91 98765 43210.`
            : "Send on WhatsApp: The number is empty: a variable in the number setting had no value.")
    }

    const text = render(config.message, context)
    let templateName = ""
    let languageCode = ""
    let templateValues: string[] = []
    let mediaUrl = ""

    if (config.kind === "text") {
        if (!text) throw new NonRetriableError("Send on WhatsApp: The message is empty. Write the text, or insert a variable that holds it.")
        if (text.length > WHATSAPP_TEXT_MAX) {
            throw new NonRetriableError(`Send on WhatsApp: The message is ${text.length.toLocaleString()} characters; WhatsApp allows ${WHATSAPP_TEXT_MAX.toLocaleString()} in one message.`)
        }
    } else if (config.kind === "template") {
        templateName = render(config.templateName, context)
        languageCode = render(config.languageCode, context)
        if (!TEMPLATE_NAME_PATTERN.test(templateName)) {
            throw new NonRetriableError(`Send on WhatsApp: "${clip(templateName, 40)}" is not a template name: it has lowercase letters, numbers and underscores only.`)
        }
        if (!LANGUAGE_PATTERN.test(languageCode)) {
            throw new NonRetriableError(`Send on WhatsApp: "${clip(languageCode, 20)}" is not a language code. Use one like en, en_US or pt_BR.`)
        }
        // WhatsApp refuses a template with an empty value, or one with line breaks or long runs of spaces.
        templateValues = config.templateValues.map((value, index) => {
            const filled = templateValue(render(value, context))
            if (!filled) throw new NonRetriableError(`Send on WhatsApp: Template value ${index + 1} is empty: a variable in it had no value.`)
            if (filled.length > WHATSAPP_PARAM_MAX) {
                throw new NonRetriableError(`Send on WhatsApp: Template value ${index + 1} is ${filled.length.toLocaleString()} characters; WhatsApp allows ${WHATSAPP_PARAM_MAX.toLocaleString()}.`)
            }
            return filled
        })
    } else {
        const word = config.kind === "image" ? "picture" : "document"
        mediaUrl = render(config.mediaUrl, context)
        if (!mediaUrl) throw new NonRetriableError(`Send on WhatsApp: The link to the ${word} is empty: a variable in it had no value.`)
        if (!isWebUrl(mediaUrl)) throw new NonRetriableError(`Send on WhatsApp: "${clip(mediaUrl, 60)}" is not a web address for the ${word}.`)
        if (isLocalAddress(mediaUrl)) {
            throw new NonRetriableError(`Send on WhatsApp: WhatsApp fetches the ${word} from its link itself, so it cannot reach "${clip(mediaUrl, 60)}", an address on your own computer or network. Use a public link.`)
        }
        if (text.length > WHATSAPP_CAPTION_MAX) {
            throw new NonRetriableError(`Send on WhatsApp: The caption is ${text.length.toLocaleString()} characters; WhatsApp allows ${WHATSAPP_CAPTION_MAX.toLocaleString()}.`)
        }
    }
    const fileName = config.kind === "document" ? render(config.fileName, context).slice(0, 240) : ""

    // Recorded before sending, so a failed send still shows what was attempted.
    report?.({
        input: {
            to,
            kind: config.kind,
            message: config.kind === "template" ? undefined : text || undefined,
            template: config.kind === "template" ? { name: templateName, language: languageCode, values: templateValues } : undefined,
            media: mediaUrl || undefined,
        },
    })

    // The access token is read inside the step and never returned from it: what a step returns is kept by Inngest.
    const delivered = await deliver<WhatsAppDelivered>(step, `whatsapp-send-${nodeId}`, async () => {
        const { token, phoneNumberId } = await loadWhatsApp(workflowId, config.credentialId)
        return attemptWhatsApp(token, phoneNumberId, {
            kind: config.kind,
            to,
            text,
            linkPreview: config.linkPreview,
            templateName,
            languageCode,
            templateValues,
            mediaUrl,
            fileName,
        })
    })

    return {
        ...context,
        [config.variableName]: { sent: true, messageId: delivered.messageId, to: delivered.to ?? to, status: delivered.status },
    }
}
