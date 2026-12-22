import {
  CircleCheckIcon,
  CircleDotIcon,
  CircleIcon,
  LockIcon,
} from "lucide-react"
import { cn } from "@/lib/utils"
import type { TopicStatus } from "../types"

export const STATUS_LABEL: Record<TopicStatus, string> = {
  todo: "To learn",
  learning: "Learning",
  done: "Done",
}

export const DIFFICULTY_LABEL = ["Easy", "Medium", "Hard"]

/** A topic's state as a shape as well as a colour. */
export function StatusIcon({
  status,
  locked,
  className,
}: {
  status: TopicStatus
  locked?: boolean
  className?: string
}) {
  const Icon =
    status === "done"
      ? CircleCheckIcon
      : status === "learning"
        ? CircleDotIcon
        : locked
          ? LockIcon
          : CircleIcon
  return (
    <Icon
      aria-label={status === "todo" && locked ? "Locked" : STATUS_LABEL[status]}
      className={cn(
        "size-4 shrink-0",
        status === "done"
          ? "text-primary"
          : status === "learning"
            ? "text-chart-3"
            : "text-muted-foreground",
        className
      )}
    />
  )
}
