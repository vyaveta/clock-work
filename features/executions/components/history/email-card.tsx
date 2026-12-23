"use client"

import { useState } from "react"
import { ArrowUpRightIcon, CheckIcon, MailIcon, PaperclipIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { CopyButton } from "./client-bits"

export type StoredEmail = {
    to?: string
    subject?: string
    body?: string
    attachments?: string[]
    messageId?: string
    threadId?: string
    sent?: boolean
}

/** An email as it went out (or was attempted), laid out like a message in a mail app. */
export function EmailCard({ email, stepLabel, failedReason, id }: { email: StoredEmail; stepLabel: string; failedReason?: string | null; id?: string }) {
    const [open, setOpen] = useState(false)
    const body = email.body ?? ""
    const long = body.length > 700 || body.split("\n").length > 14
    const gmailId = email.threadId ?? email.messageId

    return (
        <article id={id} data-pika="private" className="scroll-mt-20 overflow-hidden rounded-xl border bg-card">
            <header className="flex flex-wrap items-start gap-3 border-b bg-muted/30 px-4 py-3 sm:px-5">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <MailIcon className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                    <h3 className="font-medium leading-snug break-words">{email.subject || <span className="text-muted-foreground italic">No subject</span>}</h3>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                        To <span className="font-medium text-foreground">{email.to || "unknown"}</span>
                        <span className="mx-1.5">·</span>{stepLabel}
                    </p>
                </div>
                {email.sent ? (
                    <span className="inline-flex h-6 items-center gap-1 rounded-full bg-primary/12 px-2.5 text-xs font-medium text-primary"><CheckIcon className="size-3.5" />Sent</span>
                ) : (
                    <span className="inline-flex h-6 items-center gap-1 rounded-full bg-destructive/10 px-2.5 text-xs font-medium text-destructive"><XIcon className="size-3.5" />Not sent</span>
                )}
            </header>

            {!email.sent && failedReason && (
                <p className="border-b bg-destructive/5 px-4 py-2 text-sm text-destructive sm:px-5">{failedReason}</p>
            )}

            <div className="px-4 py-4 sm:px-5">
                <div className={cn("relative text-sm leading-relaxed whitespace-pre-wrap break-words", long && !open && "max-h-64 overflow-hidden [mask-image:linear-gradient(to_bottom,black_75%,transparent)]")}>
                    {body || <span className="text-muted-foreground italic">Empty message</span>}
                </div>
                {long && (
                    <button type="button" onClick={() => setOpen(!open)} className="mt-2 text-xs font-medium text-primary hover:underline">
                        {open ? "Show less" : "Show the full email"}
                    </button>
                )}
            </div>

            <footer className="flex flex-wrap items-center gap-2 border-t px-4 py-2.5 sm:px-5">
                {email.attachments?.length ? email.attachments.map((name) => (
                    <span key={name} className="inline-flex max-w-full items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-xs">
                        <PaperclipIcon className="size-3 shrink-0 text-muted-foreground" />
                        <span className="truncate">{name}</span>
                    </span>
                )) : <span className="text-xs text-muted-foreground">No attachments</span>}
                <div className="ml-auto flex gap-1">
                    <CopyButton value={`To: ${email.to ?? ""}\nSubject: ${email.subject ?? ""}\n\n${body}`} label="Copy" />
                    {email.sent && gmailId && (
                        <Button variant="ghost" size="xs" className="text-muted-foreground" asChild>
                            <a href={`https://mail.google.com/mail/u/0/#all/${gmailId}`} target="_blank" rel="noreferrer">
                                Open in Gmail<ArrowUpRightIcon className="size-3.5" />
                            </a>
                        </Button>
                    )}
                </div>
            </footer>
        </article>
    )
}
