"use client"

import { GlobeIcon, Link2Icon, MessageCircleIcon, Repeat2Icon, SendIcon, ThumbsUpIcon, UsersIcon } from "lucide-react"
import { readUploadedRef } from "@/features/files/lib/uploaded-ref"
import { Media } from "@/features/meta/components/post-preview"
import { TemplateText, previewableUrl } from "@/features/meta/components/post-fields"

/** Roughly how a post looks on LinkedIn, with variables still marked. */
export function LinkedInPreview({ name, text, link, image, visibility }: {
    name?: string
    text: string
    /** The link of a link post; empty otherwise. */
    link: string
    /** Image link, or an uploaded picture as made by uploadedRef(). Null when the post has no image. */
    image: string | null
    visibility: "PUBLIC" | "CONNECTIONS"
}) {
    const upload = readUploadedRef(image)
    const domain = previewableUrl(link) ? new URL(link).hostname.replace(/^www\./, "") : link ? "Link from a variable" : null
    const Audience = visibility === "CONNECTIONS" ? UsersIcon : GlobeIcon
    return (
        <article className="overflow-hidden rounded-xl border bg-card text-sm shadow-xs">
            <header className="flex items-center gap-2.5 px-3 pt-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#0A66C2] font-semibold text-white">{(name || "Y").charAt(0).toUpperCase()}</span>
                <div className="min-w-0">
                    <p className="truncate font-semibold leading-tight">{name || "Your name"}</p>
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">Now · <Audience className="size-3" />{visibility === "CONNECTIONS" ? "Connections" : "Anyone"}</p>
                </div>
            </header>
            <div className="px-3 py-2.5">
                {text
                    ? <TemplateText text={text} className="line-clamp-[8] leading-relaxed" />
                    : image === null && !link && <span className="text-muted-foreground italic">Your post text appears here</span>}
            </div>
            {image !== null && <Media url={upload ? "" : image} fileId={upload?.id} note={upload?.name ?? (image ? "Image from a variable" : "Add an image")} className="aspect-[4/3]" />}
            {image === null && domain && (
                <div className="mx-3 mb-3 flex items-center gap-2.5 rounded-lg border bg-muted/40 px-3 py-2.5">
                    <Link2Icon className="size-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0">
                        <p className="truncate text-[11px] tracking-wide text-muted-foreground uppercase">{domain}</p>
                        <p className="truncate text-xs">{link}</p>
                    </div>
                </div>
            )}
            <footer className="mt-1 grid grid-cols-4 border-t text-xs text-muted-foreground">
                {[{ icon: ThumbsUpIcon, label: "Like" }, { icon: MessageCircleIcon, label: "Comment" }, { icon: Repeat2Icon, label: "Repost" }, { icon: SendIcon, label: "Send" }].map((action) => (
                    <span key={action.label} className="flex items-center justify-center gap-1 py-2"><action.icon className="size-3.5" />{action.label}</span>
                ))}
            </footer>
        </article>
    )
}
