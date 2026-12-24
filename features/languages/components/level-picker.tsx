"use client"

import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cn } from "@/lib/utils"
import { levelsOf, type Language } from "../lib/catalog"

/** Where in a language to start. */
export function LevelPicker({
  language,
  value,
  onChange,
  disabled,
}: {
  language: Language
  value: string
  onChange: (level: string) => void
  disabled?: boolean
}) {
  const levels = levelsOf(language)
  if (levels.length < 2) return null
  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="text-sm font-medium">Start at</legend>
      <RadioGroup
        value={value}
        onValueChange={onChange}
        className="grid gap-2 sm:grid-cols-2"
      >
        {levels.map(({ id, name, about }) => (
          <Label
            key={id}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal transition-colors hover:bg-muted/50",
              value === id && "border-primary/60 bg-primary/5"
            )}
          >
            <RadioGroupItem value={id} className="mt-0.5" />
            <span>
              <span className="block text-sm font-medium">{name}</span>
              <span className="mt-0.5 block text-xs leading-normal text-muted-foreground">
                {about}
              </span>
            </span>
          </Label>
        ))}
      </RadioGroup>
    </fieldset>
  )
}

const PER_DAY = [5, 10, 15, 20, 30]

/** How many new words a day, and what that comes to. */
export function PerDayPicker({
  value,
  onChange,
}: {
  value: number
  onChange: (perDay: number) => void
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">New words a day</p>
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        spacing={0}
        className="w-full max-w-sm"
        value={String(value)}
        onValueChange={(next) => next && onChange(Number(next))}
        aria-label="New words a day"
      >
        {PER_DAY.map((count) => (
          <ToggleGroupItem
            key={count}
            value={String(count)}
            className="flex-1 tabular-nums"
          >
            {count}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <p className="text-xs text-muted-foreground">
        About {value * 30} words a month. Expect some {Math.round(value * 1.25)}{" "}
        minutes a day once words come back.
      </p>
    </div>
  )
}
