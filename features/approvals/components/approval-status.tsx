import { BanIcon, CheckIcon, ClockIcon, TimerOffIcon, XIcon } from "lucide-react"
import { cn } from "@/lib/utils"

const STATUS = {
    PENDING: { label: "Waiting", icon: ClockIcon, badge: "bg-amber-500/12 text-amber-800 dark:text-amber-300" },
    APPROVED: { label: "Approved", icon: CheckIcon, badge: "bg-primary/12 text-primary" },
    REJECTED: { label: "Rejected", icon: XIcon, badge: "bg-destructive/10 text-destructive" },
    EXPIRED: { label: "No answer in time", icon: TimerOffIcon, badge: "bg-muted text-muted-foreground" },
    CANCELLED: { label: "Withdrawn", icon: BanIcon, badge: "bg-muted text-muted-foreground" },
} as const

export function ApprovalStatusBadge({ status, className }: { status: keyof typeof STATUS; className?: string }) {
    const meta = STATUS[status]
    return (
        <span className={cn("inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap", meta.badge, className)}>
            <meta.icon className="size-3.5" />
            {meta.label}
        </span>
    )
}
