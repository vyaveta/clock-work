"use client"

import { useRef, useState, type FormEvent, type KeyboardEvent } from "react"
import { useMutation } from "@tanstack/react-query"
import { PlayIcon, SquareCodeIcon, TriangleAlertIcon } from "lucide-react"
import { toast } from "sonner"
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
    AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { CharCount, Note, ResultVariable, Section, ToggleRow, VariableChips, insertAtCursor } from "@/features/executions/components/shared/fields"
import { AsideTitle, NodeDialog } from "@/features/executions/components/shared/node-dialog"
import { parseName } from "@/features/executions/components/modify/config"
import { useTRPC } from "@/trpc/client"
import type { VariableInfo } from "@/lib/workflow-variables"
import { MAX_CODE_CHARS, codeErrorText, codeProblem, jsPath, neverReturns, sampleInput, variableProblem, type CodeData } from "./config"

const PLACEHOLDER = `// Everything from the earlier steps is in "input".
// Return what the later steps should use. For example:
return input.sheets.rows.filter((row) => row.Phone)`

// 16px on phones, as in other fields: anything smaller makes iPhones zoom in on focus.
const CODE_FIELD = "field-sizing-fixed resize-y font-mono leading-6 md:text-[13px] md:leading-5"
const OUTPUT = "max-h-60 overflow-auto rounded-lg border bg-muted/30 p-3 font-mono text-xs break-words whitespace-pre-wrap"
/** More of a result than this makes the dialog slow to draw. */
const MAX_SHOWN = 5_000

const shown = (value: unknown) => {
    const text = JSON.stringify(value, null, 2)
    return text.length > MAX_SHOWN ? `${text.slice(0, MAX_SHOWN)}\n… (${(text.length - MAX_SHOWN).toLocaleString("en-US")} more characters)` : text
}
const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export function CodeDialog({ open, onOpenChange, value, onSave, variables }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    value: CodeData
    onSave: (value: CodeData) => void
    variables: VariableInfo[]
}) {
    const [form, setForm] = useState(value)
    const [errors, setErrors] = useState<{ code?: string; variableName?: string }>({})
    const [data, setData] = useState("{}")
    const [confirming, setConfirming] = useState(false)
    const codeField = useRef<HTMLTextAreaElement>(null)
    const trpc = useTRPC()
    const test = useMutation(trpc.code.test.mutationOptions({ onError: (error) => toast.error(error.message) }))

    // Each opening starts from the saved settings.
    const [wasOpen, setWasOpen] = useState(open)
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) {
            setForm(value)
            setErrors({})
            setData(JSON.stringify(sampleInput(variables.map((variable) => variable.path)), null, 2))
            setConfirming(false)
        }
    }

    const change = (patch: Partial<CodeData>) => {
        setForm((current) => ({ ...current, ...patch }))
        setErrors({})
        // A result belongs to the code that made it.
        if (patch.code !== undefined) test.reset()
    }

    const close = () => {
        setConfirming(false)
        test.reset()
        onOpenChange(false)
    }
    const unsaved = form.code !== value.code || form.variableName !== value.variableName || form.shareCode !== value.shareCode
    /** Escape, a click outside and Cancel all come here: typed code is not thrown away without asking. */
    const requestOpenChange = (next: boolean) => {
        if (next) onOpenChange(true)
        else if (unsaved) setConfirming(true)
        else close()
    }

    const save = (event: FormEvent) => {
        event.preventDefault()
        const next = { ...form, variableName: form.variableName.trim() }
        const found = { code: codeProblem({ ...next, variableName: "code" }), variableName: variableProblem(next.variableName) }
        if (found.code || found.variableName) {
            setErrors(found)
            return
        }
        onSave({ ...next, hidden: false })
        close()
    }

    const runTest = () => {
        if (!form.code.trim()) {
            setErrors({ code: "Write the code to run." })
            return
        }
        test.mutate({ code: form.code, data: data.trim() || "{}" })
    }

    /** Puts text at the cursor the way typing does, so that Ctrl+Z still undoes it. */
    const insert = (text: string) => {
        const field = codeField.current
        if (!field) return
        field.focus()
        // The field reports the change itself. The fallback is for a browser without this old but widespread command.
        if (!document.execCommand("insertText", false, text)) change({ code: insertAtCursor(field, form.code, text) })
    }

    // Tab indents, as in an editor. Shift+Tab still moves out of the field.
    const indent = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.key !== "Tab" || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return
        event.preventDefault()
        insert("  ")
    }

    const outcome = test.data
    // Template helpers such as {{json webhook.body}} are not variables code can read.
    const readable = variables.filter((variable) => parseName(variable.path))

    return (
        <NodeDialog
            open={open}
            onOpenChange={requestOpenChange}
            icon={SquareCodeIcon}
            title="Code"
            description="Run your own JavaScript on the data from the earlier steps."
            onSubmit={save}
            aside={
                <>
                    <AsideTitle>How it works</AsideTitle>
                    <ul className="list-disc space-y-2 pl-4 text-xs text-muted-foreground">
                        <li><code className="text-foreground">input</code> holds what the earlier steps produced.</li>
                        <li><code className="text-foreground">return</code> what the later steps should use.</li>
                        <li>Good for filtering rows, reshaping data, sums and dates.</li>
                        <li><code className="text-foreground">console.log</code> lines show under the test and in the run history.</li>
                        <li>No internet, packages, files or waiting. Use an HTTP Request or Wait step for those.</li>
                        <li>Stopped after 2 seconds. Dates use the server&apos;s time zone.</li>
                    </ul>
                </>
            }
        >
            <Section
                title={<label htmlFor="code-code">JavaScript</label>}
                action={<span className="text-xs"><CharCount count={form.code.length} max={MAX_CODE_CHARS} /></span>}
            >
                <Textarea
                    id="code-code"
                    ref={codeField}
                    value={form.code}
                    onChange={(event) => change({ code: event.target.value })}
                    onKeyDown={indent}
                    placeholder={PLACEHOLDER}
                    rows={12}
                    wrap="off"
                    spellCheck={false}
                    autoCapitalize="off"
                    autoComplete="off"
                    autoCorrect="off"
                    aria-invalid={!!errors.code}
                    className={CODE_FIELD}
                />
                {errors.code && <p className="text-xs text-destructive">{errors.code}</p>}
                {neverReturns(form.code) && (
                    <Note tone="warning" icon={TriangleAlertIcon}>
                        Nothing is returned yet, so this step will fail. End the code with <code className="font-mono">return …</code>, for example <code className="font-mono">return input</code>.
                    </Note>
                )}
                {value.hidden && !form.code && <Note>The author of the workflow you copied kept this code private. Write your own.</Note>}
                <VariableChips
                    variables={readable}
                    onInsert={(token) => insert(jsPath(token.slice(2, -2)))}
                    empty="Connect a step before this one to read what it produces through input."
                />
            </Section>

            <ResultVariable
                id="code-variable"
                value={form.variableName}
                onChange={(variableName) => change({ variableName })}
                error={errors.variableName}
                outputs={[]}
                fallback="code"
                wholeValue="What your code returns"
            />

            <Section
                title={<label htmlFor="code-test-data">Try it</label>}
                description="Made-up data for input. It is used for this test only and is not saved."
                action={
                    <Button type="button" variant="outline" size="sm" onClick={runTest} disabled={test.isPending}>
                        <PlayIcon className="size-3.5" />
                        {test.isPending ? "Running…" : "Run test"}
                    </Button>
                }
            >
                <Textarea
                    id="code-test-data"
                    value={data}
                    onChange={(event) => {
                        setData(event.target.value)
                        test.reset()
                    }}
                    rows={5}
                    spellCheck={false}
                    className={CODE_FIELD}
                />
                <div aria-live="polite" className="space-y-2">
                    {outcome && !outcome.ok && <Note tone="danger" icon={TriangleAlertIcon}>{capitalized(codeErrorText(outcome.error))}</Note>}
                    {outcome?.ok && (
                        <>
                            <p className="text-xs font-medium">Returned</p>
                            <pre className={OUTPUT}>{shown(outcome.result)}</pre>
                        </>
                    )}
                    {outcome && outcome.logs.length > 0 && (
                        <>
                            <p className="text-xs font-medium">Console</p>
                            <pre className={OUTPUT}>{outcome.logs.join("\n")}</pre>
                        </>
                    )}
                </div>
            </Section>

            <ToggleRow checked={form.shareCode} onChange={(shareCode) => change({ shareCode })} title="Keep the code in public copies">
                Off: someone who copies this shared workflow gets an empty Code step. Turn it on only if the code holds no keys, phone numbers or other private data.
            </ToggleRow>

            {/* Inside the dialog on purpose: placed beside it, a click on this question counts as a click outside the
                dialog underneath, which then asks again. */}
            <AlertDialog open={confirming} onOpenChange={setConfirming}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Discard your changes?</AlertDialogTitle>
                        <AlertDialogDescription>The code you typed since the last save will be lost.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Keep editing</AlertDialogCancel>
                        <AlertDialogAction onClick={close}>Discard</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </NodeDialog>
    )
}
