import { Badge } from "@/components/ui/badge"
import type { Cost } from "../credential-types"

const LABELS: Record<Cost, string> = { free: "Free", "free tier": "Free tier", paid: "Paid" }

/** What the service itself charges. Clock Work adds nothing to it. */
export const CostBadge = ({ cost }: { cost: Cost }) => (
    <Badge variant={cost === "paid" ? "outline" : "secondary"}>{LABELS[cost]}</Badge>
)
