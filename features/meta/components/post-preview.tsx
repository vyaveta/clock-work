"use client"

/* eslint-disable @next/next/no-img-element -- previews load whatever link the user typed; next/image would need every host allow-listed */

import { useState } from "react"
import Image from "next/image"
import {
    BookmarkIcon, ClapperboardIcon, GlobeIcon, HeartIcon, ImageIcon, Link2Icon, MessageCircleIcon, SendIcon, Share2Icon, ThumbsUpIcon,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { readUploadedRef, uploadedImageUrl } from "@/features/files/lib/uploaded-ref"
import { TemplateText, previewableUrl } from "./post-fields"

/**
 * Shows an image link, or an uploaded picture (`fileId`), or a calm placeholder when the link has
 * variables, no picture is chosen yet, or the picture fails to load.
 */
export function Media({ url, fileId, note, video, className }: { url: string; fileId?: string | null; note: string; video?: boolean; className?: string }) {
    const src = video ? null : fileId ? uploadedImageUrl(fileId) : previewableUrl(url)
    const [failed, setFailed] = useState<string | null>(null)
    if (src && failed !== src) {
        return <img src={src} alt="" className={cn("w-full bg-muted object-cover", className)} onError={() => setFailed(src)} />
    }
    const Icon = video ? ClapperboardIcon : ImageIcon
    return (
        <div className={cn("flex w-full flex-col items-center justify-center gap-1.5 bg-muted/70 px-4 text-center text-muted-foreground", className)}>
            <Icon className="size-6 opacity-60" />
            <span className="line-clamp-2 max-w-full text-xs break-all">{src && failed === src ? "This image could not be loaded" : note}</span>
        </div>
    )
}

const Placeholder = ({ children }: { children: React.ReactNode }) => <span className="text-muted-foreground italic">{children}</span>

export function FacebookPreview({ pageName, message, link, image }: {
    pageName?: string
    message: string
    link: string
    /** Image link, or an uploaded picture as made by uploadedRef(). */
    image: string | null
}) {
    const upload = readUploadedRef(image)
    const domain = previewableUrl(link) ? new URL(link).hostname.replace(/^www\./, "") : link ? "Link from a variable" : null
    // Photo posts have no link card, so the link is added to the end of the text (as the node does).
    const text = image !== null && link ? [message, link].filter(Boolean).join("\n\n") : message
    return (
        <article className="overflow-hidden rounded-xl border bg-card text-sm shadow-xs">
            <header className="flex items-center gap-2.5 px-3 pt-3">
                <Image src="/logos/facebook.svg" alt="" width={32} height={32} className="size-8" />
                <div className="min-w-0">
                    <p className="truncate font-semibold leading-tight">{pageName || "Your Page"}</p>
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">Just now · <GlobeIcon className="size-3" /></p>
                </div>
            </header>
            <div className="px-3 py-2.5">
                {text ? <TemplateText text={text} className="line-clamp-[8] leading-relaxed" /> : !image && !link && <Placeholder>Your post text appears here</Placeholder>}
            </div>
            {image !== null && <Media url={upload ? "" : image} fileId={upload?.id} note={upload?.name ?? "Image from a variable"} className="aspect-[4/3]" />}
            {image === null && domain && (
                <div className="mx-3 mb-3 flex items-center gap-2.5 rounded-lg border bg-muted/40 px-3 py-2.5">
                    <Link2Icon className="size-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0">
                        <p className="truncate text-[11px] tracking-wide text-muted-foreground uppercase">{domain}</p>
                        <p className="truncate text-xs">{link}</p>
                    </div>
                </div>
            )}
            <footer className="mt-1 grid grid-cols-3 border-t text-xs text-muted-foreground">
                {[{ icon: ThumbsUpIcon, label: "Like" }, { icon: MessageCircleIcon, label: "Comment" }, { icon: Share2Icon, label: "Share" }].map((action) => (
                    <span key={action.label} className="flex items-center justify-center gap-1.5 py-2"><action.icon className="size-3.5" />{action.label}</span>
                ))}
            </footer>
        </article>
    )
}

export function InstagramPreview({ username, caption, media, reel }: {
    username?: string
    caption: string
    /** Media link, or an uploaded picture as made by uploadedRef(). */
    media: string
    reel: boolean
}) {
    const upload = readUploadedRef(media)
    const handle = (username || "your_account").replace(/^@/, "")
    const note = upload?.name ?? (media ? (reel ? "Video from the link" : "Image from a variable") : reel ? "Add a video link" : "Add an image")
    return (
        <article className="overflow-hidden rounded-xl border bg-card text-sm shadow-xs">
            <header className="flex items-center gap-2.5 px-3 py-2.5">
                <span className="rounded-full bg-gradient-to-tr from-amber-400 via-rose-500 to-fuchsia-600 p-[2px]">
                    <span className="flex size-7 items-center justify-center rounded-full bg-card">
                        <Image src="/logos/instagram.svg" alt="" width={18} height={18} className="size-[18px]" />
                    </span>
                </span>
                <p className="min-w-0 flex-1 truncate font-semibold">{handle}</p>
                {reel && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Reel</span>}
            </header>
            <Media url={upload ? "" : media} fileId={upload?.id} note={note} video={reel} className={reel ? "aspect-[9/12]" : "aspect-[4/5]"} />
            <div className="flex items-center gap-3.5 px-3 pt-2.5 text-foreground/80">
                <HeartIcon className="size-5" /><MessageCircleIcon className="size-5" /><SendIcon className="size-5" />
                <BookmarkIcon className="ml-auto size-5" />
            </div>
            <div className="px-3 pt-1.5 pb-3 leading-relaxed">
                {caption ? (
                    <div className="line-clamp-4">
                        <span className="mr-1.5 font-semibold">{handle}</span>
                        <TemplateText text={caption} className="inline" />
                    </div>
                ) : <Placeholder>Your caption appears here</Placeholder>}
            </div>
        </article>
    )
}
