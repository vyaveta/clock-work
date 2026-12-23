"use client"

import { useId, useState } from "react"
import { CheckIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { MAX_COMMENT, MAX_CONTENT } from "@/features/executions/components/approval/config"

export type Answer = { approve: boolean; content?: string; comment?: string }

/**
 * The text to review (editable if the step allows), a comment, and Approve and Reject. Used on
 * the Approvals page and on the page an emailed link opens.
 */
export function DecisionForm({ content, editable, onDecide }: {
    content: string | null
    editable: boolean
    /** Records the answer. Returns a message if it could not. */
    onDecide: (answer: Answer) => Promise<string | undefined>
}) {
    const id = useId()
    const [text, setText] = useState(content ?? "")
    const [comment, setComment] = useState("")
    const [busy, setBusy] = useState<"approve" | "reject" | null>(null)
    const [error, setError] = useState<string>()
    // A browser turns the line breaks in a text box into "\n", which is not an edit.
    const edited = editable && text !== (content ?? "").replace(/\r\n?/g, "\n")

    const decide = async (approve: boolean) => {
        setBusy(approve ? "approve" : "reject")
        setError(undefined)
        const problem = await onDecide({ approve, ...(approve && edited ? { content: text } : {}), comment: comment.trim() || undefined })
            .catch(() => "Could not send your answer. Check your connection and try again.")
        if (problem) setError(problem)
        setBusy(null)
    }

    return (
        <div className="space-y-3">
            {content && (
                <div className="space-y-1.5">
                    <label htmlFor={editable ? `${id}-text` : undefined} className="text-xs font-medium text-muted-foreground">
                        {editable ? "Text to review. You can edit it before approving." : "Text to review"}
                    </label>
                    {editable ? (
                        <Textarea
                            id={`${id}-text`}
                            value={text}
                            onChange={(event) => setText(event.target.value)}
                            maxLength={MAX_CONTENT}
                            rows={6}
                            className="max-h-96"
                        />
                    ) : (
                        <div data-pika="private" tabIndex={0} className="max-h-72 overflow-y-auto rounded-lg border bg-muted/40 px-3 py-2 text-sm break-words whitespace-pre-wrap">
                            {content}
                        </div>
                    )}
                </div>
            )}
            <div>
                <label htmlFor={`${id}-comment`} className="sr-only">Comment</label>
                <Textarea
                    id={`${id}-comment`}
                    value={comment}
                    onChange={(event) => setComment(event.target.value)}
                    maxLength={MAX_COMMENT}
                    rows={1}
                    placeholder="Add a comment (optional)"
                    className="min-h-9"
                />
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="destructive" disabled={busy !== null} onClick={() => decide(false)}>
                    {busy === "reject" ? <Spinner /> : <XIcon />}
                    Reject
                </Button>
                <Button type="button" disabled={busy !== null} onClick={() => decide(true)}>
                    {busy === "approve" ? <Spinner /> : <CheckIcon />}
                    {edited ? "Approve with your edits" : "Approve"}
                </Button>
            </div>
        </div>
    )
}
