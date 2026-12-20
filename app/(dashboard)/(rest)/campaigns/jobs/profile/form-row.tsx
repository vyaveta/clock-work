import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/** A label, one control, and under it the problem with it or a hint. `aside` sits at the label's far end (a counter, usually). */
export function FormRow({ id, label, optional, hint, error, aside, className, children }: {
  id: string
  label: string
  optional?: boolean
  hint?: string
  error?: string
  aside?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
          {optional && <span className="ml-1 font-normal text-muted-foreground">(optional)</span>}
        </label>
        {aside}
      </div>
      {children}
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

/** "412 / 1,500", turning red when over. */
export function Counter({ value, max }: { value: string; max: number }) {
  return (
    <span className={cn("text-xs tabular-nums text-muted-foreground", value.length > max && "text-destructive")}>
      {value.length.toLocaleString("en-US")} / {max.toLocaleString("en-US")}
    </span>
  )
}
