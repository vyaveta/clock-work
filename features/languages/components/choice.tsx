import type { LucideIcon } from "lucide-react"
import { Spinner } from "@/components/ui/spinner"

/** One of the things to do here, as a card to press. */
export function Choice({
  name,
  about,
  icon: Icon,
  busy = false,
  disabled,
  onChoose,
}: {
  name: string
  about: string
  icon: LucideIcon
  /** It was chosen, and is about to start. */
  busy?: boolean
  disabled?: boolean
  onChoose: () => void
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onChoose}
      className="flex items-start gap-3 rounded-xl border bg-card p-4 text-left transition-colors outline-none hover:border-primary/60 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 disabled:hover:border-border"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        {busy ? <Spinner /> : <Icon className="size-4.5" />}
      </span>
      <span>
        <span className="block font-medium">{name}</span>
        <span className="mt-0.5 block text-sm text-muted-foreground">
          {about}
        </span>
      </span>
    </button>
  )
}
