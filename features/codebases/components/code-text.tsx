"use client"

import { Fragment, useCallback, useMemo, type ReactNode } from "react"
import { Markdown } from "@/features/learning/components/markdown"
import { useCodebase } from "../hooks/use-codebase"
import { labelOf } from "../lib/parts"
import { partsWith, refText, type Ref } from "../lib/refs"

/** A place in the code that can be opened: "login.ts:12-30". */
export function RefChip({
  place,
  className = "",
}: {
  place: Ref
  className?: string
}) {
  const { openCode } = useCodebase()
  return (
    <button
      type="button"
      title={`Open ${refText(place)}`}
      onClick={() => openCode(place)}
      className={`mx-0.5 inline max-w-full rounded bg-primary/10 px-1 py-px text-left font-mono text-[0.85em] break-all text-primary outline-none hover:bg-primary/20 focus-visible:ring-3 focus-visible:ring-ring/50 ${className}`}
    >
      {refText(place, labelOf(place.path))}
    </button>
  )
}

/** What an AI says about the code. The places it names open the code there. */
export function CodeText({
  source,
  className,
}: {
  source: string
  className?: string
}) {
  const { find } = useCodebase()
  const { text, refs } = useMemo(() => find(source), [find, source])
  const show = useCallback(
    (words: string): ReactNode =>
      partsWith(words, refs).map((part, index) =>
        typeof part === "string" ? (
          <Fragment key={index}>{part}</Fragment>
        ) : (
          <RefChip key={index} place={part} />
        )
      ),
    [refs]
  )
  return <Markdown source={text} show={show} className={className} />
}
