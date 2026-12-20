"use client"

import { useState, type FormEvent } from "react"
import { CircleDollarSignIcon, ShieldCheckIcon, TriangleAlertIcon } from "lucide-react"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ChatPreview } from "@/features/chat/components/chat-preview"
import { OPT_OUT_LINE, SMS_MANY_PARTS, SMS_TEXT_MAX, addOptOut, nameCharacter, nonGsmCharacters, smsLength, withoutVariables } from "@/features/chat/sms"
import { CredentialSelect } from "@/features/credentials/components/credential-select"
import type { VariableInfo } from "@/lib/workflow-variables"
import { HAS_VARIABLE } from "../for-each/config"
import { Note, ResultVariable, Section, ToggleRow, VariableChips, insertAtCursor, useLastTextField } from "../shared/fields"
import { AsideTitle, NodeDialog } from "../shared/node-dialog"
import { SMS_FIELDS, smsProblem, type SmsField, type SmsMessageData } from "./config"

type Errors = Partial<Record<SmsField, string>>

/** How long the text is and how many parts it is billed as, under the box where it is written. */
function LengthNote({ text, optOut }: { text: string; optOut: boolean }) {
    if (!text.trim()) return null
    // {{variables}} only get a value when the workflow runs, so only what is written out is counted.
    const written = withoutVariables(addOptOut(text, optOut))
    const hasVariables = HAS_VARIABLE.test(text)
    const length = smsLength(written)
    const odd = nonGsmCharacters(written)
    const shownOdd = odd.slice(0, 6).map(nameCharacter).join("  ")
    return (
        <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground tabular-nums" data-testid="sms-length">
                {length.characters.toLocaleString()} characters{hasVariables ? " without the variables" : ""} · {length.parts} {length.parts === 1 ? "part" : "parts"}
                {length.parts > 1 && <> (up to {length.perPart} characters each)</>}
                {hasVariables && <>. The variables add to it when the workflow runs.</>}
            </p>
            {odd.length > 0 && (
                <Note icon={TriangleAlertIcon} tone="warning">
                    <span className="font-medium whitespace-pre">{shownOdd}</span>{odd.length > 6 ? " …" : ""}
                    {" "}is outside the basic SMS alphabet, so the whole text is sent as Unicode: 70 characters a part instead of 160, and a longer text costs more. Plain quotes and letters keep it at 160.
                </Note>
            )}
            {length.parts >= SMS_MANY_PARTS && (
                <Note icon={CircleDollarSignIcon} tone="warning">
                    That is {length.parts} parts, and Twilio bills each part as a text of its own.
                </Note>
            )}
        </div>
    )
}

export function SmsMessageDialog({ open, onOpenChange, value, onSave, variables }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    value: SmsMessageData
    onSave: (value: SmsMessageData) => void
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

    const set = (changes: Partial<SmsMessageData>) => {
        setForm((current) => ({ ...current, ...changes }))
        setErrors({})
    }

    // A chip goes into the field used last, or the text.
    const insertVariable = (token: string) => {
        const element = lastField.current()
        const name = element?.name ?? ""
        if (name === "to" || name === "message") return set({ [name]: insertAtCursor(element, form[name], token) })
        set({ message: insertAtCursor(null, form.message, token) })
    }

    const save = (event: FormEvent) => {
        event.preventDefault()
        const next: SmsMessageData = { ...form, to: form.to.trim(), message: form.message.trim(), countryCode: form.countryCode.trim() }
        const problem = smsProblem(next)
        if (problem) return setErrors({ [problem.field]: problem.message })
        onSave(next)
        onOpenChange(false)
    }

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon="/logos/twilio.svg"
            title="Send SMS"
            description="Sends a text message to a phone number, through your Twilio account."
            onSubmit={save}
            onFocusCapture={lastField.onFocusCapture}
            footer={<>Sent through Twilio. Twilio bills your own account for each part of each text.</>}
            aside={(
                <>
                    <AsideTitle>Preview</AsideTitle>
                    <ChatPreview service="sms" text={addOptOut(form.message, form.optOut && !!form.message.trim())} />
                    <p className="mt-2 text-xs text-muted-foreground">Highlighted words are variables. They are filled in when the workflow runs.</p>

                    <div className="mt-6">
                        <AsideTitle>How it works</AsideTitle>
                        <ul className="list-disc space-y-2 pl-4 text-xs text-muted-foreground">
                            <li>Texts come from your own Twilio number or sender, through your Twilio account. Twilio bills that account, and Clock Work adds nothing.</li>
                            <li>
                                To text a whole list, like the customers in a Google Sheet, put this step inside a <span className="font-medium text-foreground">For each item</span> step.
                                It sends one text for each row, with <span className="font-mono text-foreground">{"{{item.Name}}"}</span> and <span className="font-mono text-foreground">{"{{item.Phone}}"}</span> filled in from that row.
                                Choose <span className="font-medium text-foreground">Skip it and carry on</span> in the For each step, so one bad number does not stop the rest.
                            </li>
                            <li>One part holds 160 characters, or 70 when the text has a curly quote, an accent or an emoji. A longer text is sent in parts, and each part is billed.</li>
                            <li>&ldquo;sent&rdquo; means Twilio took the text for sending. It does not say the phone has received it.</li>
                            <li>Nothing is sent twice: a text is only sent again when Twilio says it did not take it.</li>
                        </ul>
                    </div>
                </>
            )}
        >
            <Section title="Where to send it" description="The Twilio account to send from, and the number to send to.">
                <CredentialSelect
                    type="TWILIO"
                    enabled={open}
                    value={form.credentialId}
                    onChange={(credentialId) => set({ credentialId })}
                    error={errors.credentialId ? { message: errors.credentialId } : undefined}
                />
                <Field data-invalid={!!errors.to}>
                    <FieldLabel htmlFor="sms-to">Send to<span className="text-xs font-normal text-muted-foreground">Required</span></FieldLabel>
                    <Input
                        id="sms-to"
                        name="to"
                        data-variables
                        value={form.to}
                        onChange={(event) => set({ to: event.target.value })}
                        placeholder="+91 98765 43210  or  {{item.Phone}}"
                        inputMode="tel"
                        autoComplete="off"
                        spellCheck={false}
                        aria-invalid={!!errors.to}
                        className="font-mono"
                    />
                    {errors.to
                        ? <FieldError>{errors.to}</FieldError>
                        : <FieldDescription>The person&apos;s number with its country code. A +, spaces, dashes and brackets are fine. In a loop, use the column that holds the numbers.</FieldDescription>}
                </Field>
                <Field data-invalid={!!errors.countryCode}>
                    <FieldLabel htmlFor="sms-country-code">Country code for numbers without one<span className="text-xs font-normal text-muted-foreground">Optional</span></FieldLabel>
                    <Input
                        id="sms-country-code"
                        name="countryCode"
                        value={form.countryCode}
                        onChange={(event) => set({ countryCode: event.target.value })}
                        placeholder="+91"
                        inputMode="tel"
                        autoComplete="off"
                        spellCheck={false}
                        aria-invalid={!!errors.countryCode}
                        className="font-mono sm:w-40"
                    />
                    {errors.countryCode
                        ? <FieldError>{errors.countryCode}</FieldError>
                        : <FieldDescription>A number that starts with + or 00 is used as it is. One that does not, like 98765 43210, gets this country code in front. Leave it empty to refuse such numbers.</FieldDescription>}
                </Field>
            </Section>

            <Section title="What to send">
                <Field data-invalid={!!errors.message}>
                    <FieldLabel htmlFor="sms-message">Text<span className="text-xs font-normal text-muted-foreground">Required</span></FieldLabel>
                    <Textarea
                        id="sms-message"
                        name="message"
                        data-variables
                        value={form.message}
                        onChange={(event) => set({ message: event.target.value })}
                        rows={5}
                        className="max-h-72"
                        placeholder="Hi {{item.Name}}, our sale starts today: 20% off everything. Show this text in store."
                        aria-invalid={!!errors.message}
                    />
                    {errors.message
                        ? <FieldError>{errors.message}</FieldError>
                        : <FieldDescription>Plain text only, up to {SMS_TEXT_MAX.toLocaleString()} characters.</FieldDescription>}
                </Field>
                <LengthNote text={form.message} optOut={form.optOut} />
                <VariableChips variables={variables} onInsert={insertVariable} />
            </Section>

            <ToggleRow checked={form.optOut} onChange={(optOut) => set({ optOut })} title="Add an opt-out line">
                Ends every text with &ldquo;{OPT_OUT_LINE}&rdquo; on a line of its own. On US and Canadian numbers, Twilio handles STOP replies itself and stops texting that person. The line counts toward the text&apos;s length.
            </ToggleRow>

            <Note icon={ShieldCheckIcon}>
                Only text people who agreed to hear from you. Some countries need a registered sender before texts get through, such as the United States and India. A Twilio trial account can only text numbers you have verified in the Twilio Console.
            </Note>
            <Note icon={CircleDollarSignIcon}>
                Twilio bills your own account for each part of each text, and Clock Work adds no charge. Check Twilio&apos;s price for the country you send to before texting a long list.
            </Note>

            <ResultVariable
                id="sms-variable"
                value={form.variableName}
                onChange={(variableName) => set({ variableName })}
                error={errors.variableName}
                fallback="sms"
                outputs={SMS_FIELDS}
            />
        </NodeDialog>
    )
}
