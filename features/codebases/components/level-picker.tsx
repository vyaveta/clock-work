"use client"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useCodebase } from "../hooks/use-codebase"
import { LEVELS } from "../types"
import { LEVEL_NAME } from "./explanation"

/** Whom things are explained to. Each level has explanations of its own, and they are all kept. */
export function LevelPicker() {
  const { level, setLevel } = useCodebase()
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      spacing={0}
      value={level}
      onValueChange={(next) => {
        const chosen = LEVELS.find((one) => one === next)
        if (chosen) setLevel(chosen)
      }}
      aria-label="Explain it for"
    >
      {LEVELS.map((one) => (
        <ToggleGroupItem key={one} value={one}>
          {LEVEL_NAME[one]}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
