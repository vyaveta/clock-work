import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { cn } from "@/lib/utils"

/** Up to two initials: "Ada Lovelace" → "AL", "ada" → "A". Words that don't start with a letter or digit, like "(work)", are skipped. */
export function initials(name: string) {
    const letters = name
        .trim()
        .split(/\s+/)
        .map((word) => word.match(/^[\p{L}\p{N}]/u)?.[0])
        .filter((letter): letter is string => !!letter)
    if (!letters.length) return "?"
    const first = letters[0]
    const last = letters.length > 1 ? letters[letters.length - 1] : ""
    return (first + last).toUpperCase()
}

/** A person's photo, or their initials when there is none or it fails to load. */
export function UserAvatar({ name, image, className, fallbackClassName }: {
    name: string
    image?: string | null
    className?: string
    fallbackClassName?: string
}) {
    return (
        <Avatar className={className}>
            {/* Google profile photos often refuse to load when a referrer is sent. */}
            {image && <AvatarImage src={image} alt="" referrerPolicy="no-referrer" />}
            <AvatarFallback className={cn("bg-primary/15 font-medium text-primary", fallbackClassName)}>
                {initials(name)}
            </AvatarFallback>
        </Avatar>
    )
}
