import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

/**
 * The skills a person starred in their career profile, as small tags. They are the person's own words, so they are text
 * only: never a link, and never anything but a short name.
 */
export function KeySkills({ skills, heading = true, className }: { skills: string[]; heading?: boolean; className?: string }) {
    if (!skills.length) return null
    return (
        <div className={cn("space-y-1.5", className)}>
            {heading && <p className="text-xs font-medium text-muted-foreground">Key skills</p>}
            <ul aria-label="Key skills" className="flex flex-wrap gap-1.5">
                {skills.map((skill) => (
                    <li key={skill} className="max-w-full">
                        {/* A name is at most 40 characters, which can be wider than a phone card: cut it, and show it whole on hover. */}
                        <Badge variant="secondary" title={skill} className="h-6 max-w-full px-2.5 text-xs">
                            <span className="truncate">{skill}</span>
                        </Badge>
                    </li>
                ))}
            </ul>
        </div>
    )
}
