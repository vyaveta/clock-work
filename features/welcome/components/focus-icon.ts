import {
  BriefcaseBusinessIcon,
  GraduationCapIcon,
  LayoutGridIcon,
  ScrollTextIcon,
  WorkflowIcon,
  type LucideIcon,
} from "lucide-react"
import type { Focus } from "../lib/focus"

/** The same pictures as in the sidebar. */
export const FOCUS_ICON: Record<Focus, LucideIcon> = {
  learning: GraduationCapIcon,
  automation: WorkflowIcon,
  jobs: BriefcaseBusinessIcon,
  goals: ScrollTextIcon,
  everything: LayoutGridIcon,
}
