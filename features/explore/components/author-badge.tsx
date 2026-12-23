import Link from "next/link"
import { UserRoundIcon } from "lucide-react"
import { UserAvatar } from "@/components/user-avatar"
import { cn } from "@/lib/utils"

type Author = { id: string; name: string; image: string | null; isSelf: boolean } | null

/** Who made a workflow: a link to their profile, "You", or "Private user" for a private profile. */
export function AuthorBadge({ author, className, avatarClassName }: { author: Author; className?: string; avatarClassName?: string }) {
    if (!author) {
        return (
            <span className={cn("inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground", className)} title="This person keeps their profile private">
                <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full border border-dashed", avatarClassName)}>
                    <UserRoundIcon className="size-3" />
                </span>
                <span className="truncate">Private user</span>
            </span>
        )
    }
    return (
        <Link
            href={`/people/${encodeURIComponent(author.id)}`}
            data-pika="private"
            className={cn("relative z-10 inline-flex min-w-0 items-center gap-1.5 rounded text-xs text-muted-foreground hover:text-foreground hover:underline", className)}
        >
            <UserAvatar name={author.name} image={author.image} className={cn("size-5", avatarClassName)} fallbackClassName="text-[9px]" />
            <span className="truncate">{author.isSelf ? "You" : author.name}</span>
        </Link>
    )
}
