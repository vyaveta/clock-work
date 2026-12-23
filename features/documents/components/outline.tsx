"use client"

import { useState } from "react"
import Link from "next/link"
import { ChevronDownIcon } from "lucide-react"
import { FILES_PAGE } from "@/features/pika/lib/guides"
import { cn } from "@/lib/utils"
import type { Section } from "../lib/document"
import { pagesText } from "./file-list"

const FEW = 14

/** The headings worth showing first: as deep as they go without getting long. */
function shortened(sections: Section[]) {
  const top = Math.min(...sections.map(({ level }) => level))
  for (let deepest = 6; deepest >= top; deepest--) {
    const shown = sections.filter(({ level }) => level <= deepest)
    if (shown.length <= FEW) return shown
  }
  return sections.filter(({ level }) => level === top).slice(0, FEW)
}

const item =
  "block w-full rounded-md px-2 py-1 text-left text-sm break-words text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"

/** What is in the file, beside the conversation. Pressing a part has it explained. */
export function Outline({
  subject,
  onAsk,
}: {
  subject:
    | { kind: "file"; file: { sections: Section[]; guessed: boolean } }
    | { kind: "all"; files: { id: string; name: string; pages: number }[] }
  onAsk: (question: string) => void
}) {
  // On a phone it would push the conversation off the screen.
  const [open, setOpen] = useState(false)
  const [whole, setWhole] = useState(false)
  const sections = subject.kind === "file" ? subject.file.sections : []
  if (subject.kind === "file" && !sections.length) return null
  const few = sections.length ? shortened(sections) : []
  const shown = whole ? sections : few
  const top = Math.min(...shown.map(({ level }) => level))
  return (
    <aside className="mt-4 h-fit lg:sticky lg:top-20 lg:mt-6 lg:w-64 lg:shrink-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between rounded-lg border bg-card px-3 py-2 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 lg:hidden"
      >
        {subject.kind === "file" ? "In this file" : "The files"}
        <ChevronDownIcon
          className={cn("size-4 transition-transform", open && "rotate-180")}
        />
      </button>
      <div
        className={cn(
          "mt-2 lg:mt-0 lg:block lg:max-h-[calc(100dvh-9rem)] lg:overflow-y-auto",
          !open && "hidden"
        )}
      >
        <h2 className="hidden px-2 pb-2 text-sm font-medium lg:block">
          {subject.kind === "file" ? "In this file" : "The files"}
        </h2>
        <ul data-pika="free">
          {subject.kind === "all"
            ? subject.files.map(({ id, name, pages }) => (
                <li key={id}>
                  <Link href={`${FILES_PAGE}/${id}`} className={item}>
                    {name}{" "}
                    <span className="text-xs opacity-70">
                      {pagesText(pages)}
                    </span>
                  </Link>
                </li>
              ))
            : shown.map(({ title, page, level }, index) => (
                <li key={index}>
                  <button
                    type="button"
                    title={`Explain “${title}”`}
                    onClick={() => {
                      setOpen(false)
                      onAsk(`Explain the part “${title}” on page ${page}`)
                    }}
                    className={item}
                    style={{
                      paddingLeft: `${0.5 + Math.min(level - top, 4) * 0.75}rem`,
                    }}
                  >
                    {title}{" "}
                    <span className="text-xs whitespace-nowrap opacity-70">
                      {subject.file.guessed ? "about " : ""}p. {page}
                    </span>
                  </button>
                </li>
              ))}
        </ul>
        {few.length < sections.length && (
          <button
            type="button"
            onClick={() => setWhole(!whole)}
            className="px-2 pt-1.5 text-xs font-medium text-primary hover:underline"
          >
            {whole ? "Show less" : `Show all ${sections.length} parts`}
          </button>
        )}
      </div>
    </aside>
  )
}
