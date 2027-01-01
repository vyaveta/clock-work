import {
  BookOpenIcon,
  CarIcon,
  DumbbellIcon,
  GraduationCapIcon,
  HandCoinsIcon,
  HomeIcon,
  LandmarkIcon,
  PhoneIcon,
  PlugZapIcon,
  ShieldCheckIcon,
  ShoppingBasketIcon,
  SmileIcon,
  SparklesIcon,
  StethoscopeIcon,
  UserRoundIcon,
  UtensilsIcon,
  WifiIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react"
import { cn } from "@/lib/utils"
import type { PayeeKind } from "../options"

/** What a name says about itself. The first that fits. */
const ICONS: [RegExp, LucideIcon][] = [
  [/dent|tooth|teeth|braces|orthodon/i, SmileIcon],
  [/rent|house|home|flat|apartment|landlord|hostel|\bpg\b|owner/i, HomeIcon],
  [/doctor|dr\.?\s|clinic|hospital|medic|pharma|physio/i, StethoscopeIcon],
  [/loan|emi|bank|credit|chitt?y|chit fund/i, LandmarkIcon],
  [/school|college|tuition|fees|universit/i, GraduationCapIcon],
  [/course|class|book|lesson/i, BookOpenIcon],
  [/wifi|internet|broadband|fib(er|re)/i, WifiIcon],
  [/electric|current bill|power|\bgas\b|water/i, PlugZapIcon],
  [/phone|mobile|recharge|jio|airtel/i, PhoneIcon],
  [/insur|\blic\b|policy/i, ShieldCheckIcon],
  [/\bcar\b|bike|scooter|petrol|fuel|taxi|parking/i, CarIcon],
  [/gym|fitness|yoga|sport/i, DumbbellIcon],
  [/grocer|supermarket|milk|vegetable/i, ShoppingBasketIcon],
  [/food|restaurant|mess|canteen|tiffin|cook/i, UtensilsIcon],
  [/maid|clean|laundry/i, SparklesIcon],
  [/mechanic|repair|plumber|electrician|carpenter/i, WrenchIcon],
]
const BY_KIND: Record<PayeeKind, LucideIcon> = {
  total: HandCoinsIcon,
  monthly: LandmarkIcon,
  open: UserRoundIcon,
}

/** A picture for a payee, guessed from its name. It only decorates: the name is always beside it. */
export function PayeeIcon({
  name,
  kind,
  className,
}: {
  name: string
  kind: PayeeKind
  className?: string
}) {
  const Icon = ICONS.find(([words]) => words.test(name))?.[1] ?? BY_KIND[kind]
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground",
        className
      )}
    >
      <Icon className="size-5" />
    </span>
  )
}
