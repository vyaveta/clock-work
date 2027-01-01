"use client"

import { useState } from "react"
import Link from "next/link"
import { SearchIcon, WorkflowIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import type { Shelf } from "../server/library"

/** Every document, by what it is about, and a search through their titles and parts. */
export function DocsList({ shelves }: { shelves: Shelf[] }) {
  const [query, setQuery] = useState("")
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = shelves
    .map(({ title, docs }) => ({
      title,
      docs: docs.flatMap((doc) => {
        const all = [doc.title, doc.about, ...doc.parts].join(" ").toLowerCase()
        if (!words.every((word) => all.includes(word))) return []
        // The part that has it, when the title doesn't say.
        const part = words.length
          ? doc.parts.find((one) =>
              words.every((word) => one.toLowerCase().includes(word))
            )
          : undefined
        return [{ ...doc, part }]
      }),
    }))
    .filter(({ docs }) => docs.length)

  return (
    <div className="space-y-8">
      <div className="relative max-w-md">
        <SearchIcon
          aria-hidden
          className="absolute top-2.5 left-3 size-4 text-muted-foreground"
        />
        <Input
          type="search"
          value={query}
          aria-label="Search the documentation"
          placeholder="Search the documentation"
          className="pl-9"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {shown.map(({ title, docs }) => (
        <section key={title} aria-label={title}>
          <h2 className="mb-3 text-sm font-medium text-muted-foreground">
            {title}
          </h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {docs.map(
              ({ name, href, title, about, minutes, hasVisual, part }) => (
                <li key={name}>
                  <Link
                    href={href}
                    className="flex h-full flex-col gap-2 rounded-xl border bg-card p-4 transition-colors outline-none hover:border-primary/40 focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <span className="font-medium">{title}</span>
                    <span className="line-clamp-2 text-sm text-muted-foreground">
                      {part ? `In it: ${part}` : about}
                    </span>
                    <span className="mt-auto flex items-center gap-2 pt-1 text-xs text-muted-foreground">
                      {minutes} min read
                      {hasVisual && (
                        <Badge variant="secondary">
                          <WorkflowIcon aria-hidden />
                          Visual guide
                        </Badge>
                      )}
                    </span>
                  </Link>
                </li>
              )
            )}
          </ul>
        </section>
      ))}
      {!shown.length && (
        <p className="text-sm text-muted-foreground">
          Nothing in the documentation has “{query.trim()}”.
        </p>
      )}
    </div>
  )
}
