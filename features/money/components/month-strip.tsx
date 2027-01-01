import {
  CheckIcon,
  CircleAlertIcon,
  CircleDashedIcon,
  CircleDotDashedIcon,
  type LucideIcon,
} from "lucide-react"
import { cn } from "@/lib/utils"
import type { MonthLine } from "../lib/months"

export type Look = { label: string; icon: LucideIcon; box: string; ink: string }

/** How a month looks. Never by its colour alone: each has its own sign and word. */
export function lookOf(line: MonthLine): Look {
  if (line.status === "paid")
    return {
      label: "Paid",
      icon: CheckIcon,
      box: "border-transparent bg-primary/15",
      ink: "text-primary",
    }
  if (line.status === "part")
    return {
      label: "Partly paid",
      icon: CircleDotDashedIcon,
      box: line.overdue ? "border-destructive/50" : "border-primary/40",
      ink: line.overdue ? "text-destructive" : "text-primary",
    }
  if (line.status === "late")
    return {
      label: "Not paid",
      icon: CircleAlertIcon,
      box: "border-destructive/50 bg-destructive/5",
      ink: "text-destructive",
    }
  return {
    label: "Not due yet",
    icon: CircleDashedIcon,
    box: "border-dashed",
    ink: "text-muted-foreground",
  }
}

/** A status as a small sign with its word. */
export function MonthBadge({ line }: { line: MonthLine }) {
  const { label, icon: Icon, ink } = lookOf(line)
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs", ink)}>
      <Icon aria-hidden className="size-3.5" />
      {label}
    </span>
  )
}
