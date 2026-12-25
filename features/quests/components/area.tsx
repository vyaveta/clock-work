import {
  BriefcaseBusinessIcon,
  GraduationCapIcon,
  HeartPulseIcon,
  HouseIcon,
  IdCardIcon,
  PartyPopperIcon,
  StarIcon,
  UsersIcon,
  WalletIcon,
  type LucideIcon,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { AREAS, type AreaId } from "../options"

export const AREA_ICONS: Record<AreaId, LucideIcon> = {
  career: BriefcaseBusinessIcon,
  study: GraduationCapIcon,
  paperwork: IdCardIcon,
  health: HeartPulseIcon,
  home: HouseIcon,
  money: WalletIcon,
  people: UsersIcon,
  fun: PartyPopperIcon,
  other: StarIcon,
}

/** Which part of life a quest belongs to. */
export function AreaBadge({
  area,
  className,
}: {
  area: AreaId
  className?: string
}) {
  const Icon = AREA_ICONS[area]
  return (
    <span
      title={AREAS[area].label}
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary",
        className
      )}
    >
      <Icon aria-hidden className="size-4.5" />
      <span className="sr-only">{AREAS[area].label}</span>
    </span>
  )
}
