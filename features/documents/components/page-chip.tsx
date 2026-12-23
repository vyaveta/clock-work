"use client"

import { Fragment } from "react"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { placeIn } from "../lib/cite"
import { markSource } from "../lib/excerpt"
import type { Source } from "../types"

/** Where a passage is, in full: its file when there are several, the page and the part. */
export const placeOf = (source: Source, files: string[]) =>
  [files.length > 1 && source.name, placeIn(source, []), source.heading]
    .filter(Boolean)
    .join(" · ")

/** Opens a long passage at the sentence that matters. */
const toMark = (box: HTMLElement | null) => {
  const mark = box?.querySelector("mark")
  if (box && mark) box.scrollTop = mark.offsetTop - 40
}

/** Its own part, so a passage is only looked through when it is opened. */
function Passage({ text, said }: { text: string; said: string }) {
  return (
    <p
      ref={toMark}
      className="relative max-h-64 overflow-y-auto text-sm break-words whitespace-pre-wrap"
    >
      {markSource(text, said).map(({ text, asked }, index) =>
        asked ? (
          <mark
            key={index}
            className="rounded-sm bg-primary/15 text-foreground"
          >
            {text}
          </mark>
        ) : (
          <Fragment key={index}>{text}</Fragment>
        )
      )}
    </p>
  )
}

/** Behind something in an answer: the page it comes from. Pressing it shows what it says there. */
export function PageChip({
  source,
  said,
  files,
}: {
  source: Source
  /** What the answer says right before it. */
  said: string
  files: string[]
}) {
  return (
    <Popover>
      <PopoverTrigger
        aria-label={`Where this is from: ${placeOf(source, files)}`}
        className="mx-0.5 inline-flex max-w-40 items-center rounded-md bg-primary/10 px-1.5 align-baseline text-[0.7rem] leading-5 font-medium text-primary transition-colors outline-none hover:bg-primary/20 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="truncate">{placeIn(source, files)}</span>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={16}
        className="w-96 max-w-[calc(100vw-2rem)] gap-2 p-3"
      >
        <p className="text-xs font-medium break-words text-muted-foreground">
          {placeOf(source, files)}
        </p>
        <Passage
          text={source.text ?? "This text is not in your database any more."}
          said={said}
        />
      </PopoverContent>
    </Popover>
  )
}
