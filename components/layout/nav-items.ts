import {
    AudioLinesIcon,
    BellIcon,
    CompassIcon,
    CreditCardIcon,
    HistoryIcon,
    ImagesIcon,
    KeyRoundIcon,
    MailIcon,
    MessageSquarePlusIcon,
    Settings2Icon,
    ShieldCheckIcon,
    UserCheckIcon,
    WorkflowIcon,
    type LucideIcon,
} from "lucide-react"

/** `also`: other sections that count as this item, for pages reached from it. */
export type NavItem = { title: string; url: string; icon: LucideIcon; also?: string[] }

/**
 * The pages in the sidebar, apart from the campaigns (see campaigns.ts). Pika opens them by name
 * (features/pika/lib/names.ts), so a page added here should get the words people call it there.
 */
export const WORKSPACE: NavItem[] = [
    { title: "Workflows", url: "/workflows", icon: WorkflowIcon },
    { title: "Credentials", url: "/credentials", icon: KeyRoundIcon },
    { title: "Assets", url: "/assets", icon: ImagesIcon },
    { title: "Executions", url: "/executions", icon: HistoryIcon },
    { title: "Sent emails", url: "/emails", icon: MailIcon },
]

export const APPROVALS: NavItem = { title: "Approvals", url: "/approvals", icon: UserCheckIcon }

// People's profiles are opened from their workflows in Explore.
export const EXPLORE: NavItem = { title: "Explore", url: "/explore", icon: CompassIcon, also: ["/people"] }
export const ADMIN: NavItem = { title: "Admin panel", url: "/admin", icon: ShieldCheckIcon }
export const PIKA: NavItem = { title: "Pika", url: "/pika", icon: AudioLinesIcon }
export const NOTIFICATIONS: NavItem = { title: "Notifications", url: "/notifications", icon: BellIcon }
export const BILLING: NavItem = { title: "Billing", url: "/billing", icon: CreditCardIcon }
export const FEEDBACK: NavItem = { title: "Feedback", url: "/feedback", icon: MessageSquarePlusIcon }
export const SETTINGS: NavItem = { title: "Settings", url: "/settings", icon: Settings2Icon }
