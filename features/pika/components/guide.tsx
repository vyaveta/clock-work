import { InlineText } from "@/features/learning/components/markdown"
import { cn } from "@/lib/utils"
import type { Guide } from "../lib/guides"

/** A guide's steps, one under the other. `whole`: up to its very end, away from the page where that is done. */
export function GuideSteps({
  guide,
  whole = false,
  className,
}: {
  guide: Guide
  whole?: boolean
  className?: string
}) {
  const steps = whole && guide.last ? [...guide.steps, guide.last] : guide.steps
  return (
    <div className={cn("space-y-3 text-sm", className)}>
      <ol className="list-decimal space-y-1.5 pl-4 text-muted-foreground [&_a]:font-medium [&_a]:text-primary [&_strong]:font-medium [&_strong]:text-foreground">
        {steps.map((step) => (
          <li key={step}>
            <InlineText text={step} />
          </li>
        ))}
      </ol>
      {guide.after && (
        <p className="text-xs text-muted-foreground">
          <InlineText text={guide.after} />
        </p>
      )}
    </div>
  )
}
