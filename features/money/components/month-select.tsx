"use client"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { longMonth } from "../lib/months"

/** A select item can't have an empty value, so "no month" has a name. */
const NONE = "none"

/** Picks a month from a list. Not every browser has a field for months. */
export function MonthSelect({
  id,
  value,
  onChange,
  months,
  none,
  name = longMonth,
}: {
  id: string
  value: string | null
  onChange: (month: string | null) => void
  months: string[]
  /** What it says when there is no month. Without it, one has to be picked. */
  none?: string
  name?: (month: string) => string
}) {
  const offered =
    value && !months.includes(value) ? [value, ...months].sort() : months
  return (
    <Select
      value={value ?? (none ? NONE : "")}
      onValueChange={(next) => onChange(next === NONE ? null : next)}
    >
      <SelectTrigger id={id} className="w-full">
        <SelectValue placeholder="Choose a month" />
      </SelectTrigger>
      <SelectContent position="popper" className="max-h-72">
        {none && <SelectItem value={NONE}>{none}</SelectItem>}
        {offered.map((month) => (
          <SelectItem key={month} value={month}>
            {name(month)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
