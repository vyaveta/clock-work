import Handlebars from "handlebars"
import { NonRetriableError } from "inngest"
import { clip } from "@/features/chat/failure"
import { deliver } from "@/features/chat/server/deliver"
import { attemptTwilio, loadTwilio } from "@/features/chat/server/twilio"
import { SMS_TEXT_MAX, addOptOut, normalizeSmsNumber, smsLength, type SmsDelivered } from "@/features/chat/sms"
import { withNodeStatus } from "@/features/executions/lib/node-status"
import type { NodeExecutor, NodeExecutorParams, WorkflowContext } from "@/features/executions/types"
import { errorText } from "@/features/meta/server/template"
import { smsProblem, toSmsData, type SmsMessageData } from "./config"

type Params = NodeExecutorParams<Partial<SmsMessageData>>

/** Fills {{variables}} from earlier steps. Text is not HTML-escaped: it goes to the phone as plain text. */
function render(template: string, context: WorkflowContext) {
    if (!template) return ""
    try {
        return Handlebars.compile(template, { noEscape: true })(context).trim()
    } catch (error) {
        throw new NonRetriableError(`Send SMS: A {{variable}} in the step could not be read (${errorText(error, "unknown error")}).`, { cause: error })
    }
}

/**
 * Send SMS: sends a text message through the person's own Twilio account. Everything that can be checked is
 * checked before the call, and a text is only tried again when Twilio said it did not take it (so it cannot
 * be sent twice). In a For each loop it sends one text for each item. See documentation/SMS_NODE.md.
 */
export const smsMessageExecutor: NodeExecutor<Partial<SmsMessageData>> = (params) =>
    withNodeStatus(params.step, params.nodeId, "Could not send the SMS", () => send(params))

async function send({ data, nodeId, workflowId, context, step, report }: Params) {
    const config = toSmsData(data)
    // Bad settings won't get better on a retry.
    const problem = smsProblem(config)
    if (problem) throw new NonRetriableError(`Send SMS: ${problem.message}`)

    const toText = render(config.to, context)
    const to = normalizeSmsNumber(toText, config.countryCode)
    if (!to) {
        throw new NonRetriableError(toText
            ? `Send SMS: "${clip(toText, 30)}" is not a phone number. Write it with its country code, like +91 98765 43210${config.countryCode ? "" : ", or set the country code for numbers without one"}.`
            : "Send SMS: The number is empty: a variable in the number setting had no value.")
    }

    const body = render(config.message, context)
    if (!body) throw new NonRetriableError("Send SMS: The text is empty: a variable in it had no value. Write the text, or insert a variable that holds it.")
    const text = addOptOut(body, config.optOut)
    if (text.length > SMS_TEXT_MAX) {
        throw new NonRetriableError(`Send SMS: The text is ${text.length.toLocaleString()} characters; Twilio allows ${SMS_TEXT_MAX.toLocaleString()} in one text.`)
    }
    const length = smsLength(text)

    // Recorded before sending, so a failed send still shows what was attempted.
    report?.({ input: { to, message: text, parts: length.parts, encoding: length.encoding } })

    // The Auth Token is read inside the step and never returned from it: what a step returns is kept by Inngest.
    const delivered = await deliver<SmsDelivered>(step, `sms-send-${nodeId}`, async () => {
        const login = await loadTwilio(workflowId, config.credentialId)
        return attemptTwilio(login, { to, text })
    })

    return {
        ...context,
        [config.variableName]: {
            sent: true,
            sid: delivered.sid,
            status: delivered.status,
            to: delivered.to ?? to,
            from: delivered.from,
            segments: delivered.segments ?? length.parts,
        },
    }
}
