import type { ComponentType } from "react"
import { GlobeIcon } from "lucide-react"
import { GitHubIcon, InstagramIcon, LinkedInIcon, XIcon, YouTubeIcon } from "@/components/brand-icons"
import { cn } from "@/lib/utils"
import { socialLinkText, type SocialKey } from "@/features/profile/lib/public-profile"

export const SOCIAL_ICONS: Record<SocialKey, ComponentType<{ className?: string }>> = {
    linkedin: LinkedInIcon,
    github: GitHubIcon,
    x: XIcon,
    instagram: InstagramIcon,
    youtube: YouTubeIcon,
    website: GlobeIcon,
}

type Link = { key: SocialKey; label: string; url: string }

/**
 * A profile's links, opened in a new tab. They're the owner's own words, so search engines
 * don't follow them and the opened page can't reach back to this one.
 */
export function SocialLinks({ links, short = false, className }: { links: Link[]; short?: boolean; className?: string }) {
    if (!links.length) return null
    return (
        <ul data-pika="private" className={cn("flex flex-wrap gap-2", className)}>
            {links.map((link) => {
                const Icon = SOCIAL_ICONS[link.key]
                return (
                    <li key={link.key} className="min-w-0">
                        <a
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer nofollow ugc"
                            title={link.url}
                            className="inline-flex max-w-full items-center gap-1.5 rounded-full border bg-background px-3 py-1 text-xs font-medium transition-colors hover:border-primary/40 hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                        >
                            <Icon className="size-3.5 shrink-0" />
                            <span className="truncate">{short ? link.label : socialLinkText(link.key, link.url)}</span>
                            <span className="sr-only">{short || link.key === "website" ? "" : ` on ${link.label}`} (opens in a new tab)</span>
                        </a>
                    </li>
                )
            })}
        </ul>
    )
}
