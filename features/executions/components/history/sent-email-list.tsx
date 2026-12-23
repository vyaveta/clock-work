"use client"

import { useState } from "react"
import Link from "next/link"
import { ArrowUpRightIcon, CheckIcon, ChevronDownIcon, PaperclipIcon, Repeat2Icon, SearchIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { SentEmailItem } from "@/features/executions/server/sent-emails"
import { CopyButton, RelativeTime } from "./client-bits"
import { stepAnchor } from "./meta"

function SentEmailRow({ item }: { item: SentEmailItem }) {
    const [open, setOpen] = useState(false)
    const { email } = item
    const sent = email.sent === true
    const gmailId = email.threadId ?? email.messageId
    const body = email.body ?? ""

    return (
        <li>
            <button
                type="button"
                onClick={() => setOpen((current) => !current)}
                aria-expanded={open}
                className="group grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-3.5 text-left transition-colors hover:bg-muted/50 sm:px-5"
            >
                <span className={cn("flex size-8 items-center justify-center rounded-full", sent ? "bg-primary/12 text-primary" : "bg-destructive/10 text-destructive")} title={sent ? "Sent" : "Not sent"}>
                    {sent ? <CheckIcon className="size-4" /> : <XIcon className="size-4" />}
                    <span className="sr-only">{sent ? "Sent" : "Not sent"}</span>
                </span>
                <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{email.subject || <span className="font-normal text-muted-foreground italic">No subject</span>}</span>
                    <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="truncate">To <span className="text-foreground">{email.to || "unknown"}</span></span>
                        <span className="shrink-0">·</span>
                        {/* On a narrow screen the workflow name gives way first, so the address and the counts stay readable. */}
                        <span className="shrink-[4] truncate">{item.run.title}</span>
                        {!!email.attachments?.length && (
                            <span className="inline-flex shrink-0 items-center gap-0.5"><PaperclipIcon className="size-3" />{email.attachments.length}</span>
                        )}
                        {item.times > 1 && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 text-primary" title={`${item.times} emails have been sent to this address`}>
                                <Repeat2Icon className="size-3" />{item.times}
                                <span className="sr-only"> emails have been sent to this address</span>
                            </span>
                        )}
                    </span>
                </span>
                <span className="flex items-center gap-3 text-xs text-muted-foreground">
                    <RelativeTime date={item.sentAt} />
                    <ChevronDownIcon className={cn("size-4 transition-transform", open && "rotate-180")} />
                </span>
            </button>

            {open && (
                <div className="space-y-3 border-t bg-muted/20 px-4 py-4 sm:px-5">
                    {!sent && item.error && <p className="rounded-lg bg-destructive/5 px-3 py-2 text-sm text-destructive">{item.error}</p>}
                    <div className="max-h-96 overflow-y-auto rounded-lg border bg-card px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap break-words">
                        {body || <span className="text-muted-foreground italic">{email.to || email.subject ? "Empty message" : "This email was too long to keep."}</span>}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        {email.attachments?.map((name) => (
                            <span key={name} className="inline-flex max-w-full items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-xs">
                                <PaperclipIcon className="size-3 shrink-0 text-muted-foreground" />
                                <span className="truncate">{name}</span>
                            </span>
                        ))}
                        <div className="ml-auto flex flex-wrap gap-1">
                            <CopyButton value={`To: ${email.to ?? ""}\nSubject: ${email.subject ?? ""}\n\n${body}`} label="Copy" />
                            {sent && gmailId && (
                                <Button variant="ghost" size="xs" className="text-muted-foreground" asChild>
                                    <a href={`https://mail.google.com/mail/u/0/#all/${gmailId}`} target="_blank" rel="noreferrer">Open in Gmail<ArrowUpRightIcon className="size-3.5" /></a>
                                </Button>
                            )}
                            {email.to && (
                                <Button variant="ghost" size="xs" className="text-muted-foreground" asChild>
                                    <Link href={`/emails?q=${encodeURIComponent(email.to.trim())}`}><SearchIcon className="size-3.5" />Search this address</Link>
                                </Button>
                            )}
                            <Button variant="ghost" size="xs" className="text-muted-foreground" asChild>
                                <Link href={`/executions/${item.run.id}#${stepAnchor("email", item)}`}>See the run<ArrowUpRightIcon className="size-3.5" /></Link>
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </li>
    )
}

/** The emails of one page, newest first. Each opens to show the message as it went out. */
export function SentEmailList({ items }: { items: SentEmailItem[] }) {
    return <ul data-pika="private" className="divide-y">{items.map((item) => <SentEmailRow key={item.id} item={item} />)}</ul>
}
