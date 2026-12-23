"use client"

import { useState } from "react"
import Image from "next/image"
import { ArrowUpRightIcon, CheckIcon, ImageIcon, Link2Icon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { CopyButton } from "./client-bits"
import type { StoredPost } from "./post-data"

const KIND_LABEL: Record<string, string> = { text: "Post", link: "Link post", photo: "Photo", reel: "Reel" }

const PLATFORMS = {
    facebook: { name: "Facebook", logo: "/logos/facebook.svg" },
    instagram: { name: "Instagram", logo: "/logos/instagram.svg" },
    linkedin: { name: "LinkedIn", logo: "/logos/linkedin.svg" },
}

/** A social post from a run, laid out like the post itself. */
export function PostCard({ post, stepLabel, failedReason, id }: { post: StoredPost; stepLabel: string; failedReason?: string | null; id?: string }) {
    const [open, setOpen] = useState(false)
    const instagram = post.platform === "instagram"
    const platform = PLATFORMS[post.platform ?? "facebook"] ?? PLATFORMS.facebook
    const text = post.text ?? ""
    const long = text.length > 600 || text.split("\n").length > 12
    const mediaIsLink = post.media?.startsWith("http")

    return (
        <article id={id} data-pika="private" className="scroll-mt-20 overflow-hidden rounded-xl border bg-card">
            <header className="flex flex-wrap items-start gap-3 border-b bg-muted/30 px-4 py-3 sm:px-5">
                <Image src={platform.logo} alt="" width={36} height={36} className="mt-0.5 size-9 shrink-0" />
                <div className="min-w-0 flex-1">
                    <h3 className="font-medium leading-snug break-words">
                        {KIND_LABEL[post.kind ?? "text"] ?? "Post"} on {platform.name}
                    </h3>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                        <span className="font-medium text-foreground">{post.account || "Unknown account"}</span>
                        <span className="mx-1.5">·</span>{stepLabel}
                    </p>
                </div>
                {post.posted ? (
                    <span className="inline-flex h-6 items-center gap-1 rounded-full bg-primary/12 px-2.5 text-xs font-medium text-primary"><CheckIcon className="size-3.5" />Published</span>
                ) : (
                    <span className="inline-flex h-6 items-center gap-1 rounded-full bg-destructive/10 px-2.5 text-xs font-medium text-destructive"><XIcon className="size-3.5" />Not published</span>
                )}
            </header>

            {!post.posted && failedReason && (
                <p className="border-b bg-destructive/5 px-4 py-2 text-sm text-destructive sm:px-5">{failedReason}</p>
            )}

            <div className="space-y-3 px-4 py-4 sm:px-5">
                <div className={cn("relative text-sm leading-relaxed whitespace-pre-wrap break-words", long && !open && "max-h-56 overflow-hidden [mask-image:linear-gradient(to_bottom,black_75%,transparent)]")}>
                    {text || <span className="text-muted-foreground italic">{instagram ? "No caption" : "No text"}</span>}
                </div>
                {long && (
                    <button type="button" onClick={() => setOpen(!open)} className="text-xs font-medium text-primary hover:underline">
                        {open ? "Show less" : "Show the full text"}
                    </button>
                )}
                {(post.media || post.link) && (
                    <div className="flex flex-wrap gap-2">
                        {post.media && (
                            <span className="inline-flex max-w-full items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-xs">
                                <ImageIcon className="size-3 shrink-0 text-muted-foreground" />
                                {mediaIsLink
                                    ? <a href={post.media} target="_blank" rel="noreferrer" className="truncate hover:underline">{post.media}</a>
                                    : <span className="truncate">{post.media}</span>}
                            </span>
                        )}
                        {post.link && (
                            <a href={post.link} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-xs hover:underline">
                                <Link2Icon className="size-3 shrink-0 text-muted-foreground" /><span className="truncate">{post.link}</span>
                            </a>
                        )}
                    </div>
                )}
            </div>

            <footer className="flex flex-wrap items-center gap-2 border-t px-4 py-2.5 sm:px-5">
                {post.postId ? <code className="truncate font-mono text-xs text-muted-foreground" title="Post ID">{post.postId}</code> : <span className="text-xs text-muted-foreground">No post was created</span>}
                <div className="ml-auto flex gap-1">
                    <CopyButton value={text} label="Copy text" />
                    {post.url && (
                        <Button variant="ghost" size="xs" className="text-muted-foreground" asChild>
                            <a href={post.url} target="_blank" rel="noreferrer">View post<ArrowUpRightIcon className="size-3.5" /></a>
                        </Button>
                    )}
                </div>
            </footer>
        </article>
    )
}
