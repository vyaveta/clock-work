"use client"

import Link from "next/link"
import { LANGUAGES_PAGE } from "@/features/languages/lib/pages"
import { CODEBASES_PAGE, FILES_PAGE } from "@/features/pika/lib/guides"
import { usePageOpen } from "@/features/sidebar/components/sidebar-context"
import { cn } from "@/lib/utils"

const PARTS = [
  { id: "plans", label: "Plans", href: "/campaigns/learning" },
  { id: "languages", label: "Languages", href: LANGUAGES_PAGE },
  { id: "files", label: "Files", href: FILES_PAGE },
  { id: "codebases", label: "Codebases", href: CODEBASES_PAGE },
] as const

/** The parts of the Learning campaign: plans to follow, languages to learn, files to talk about, and code to understand. */
export function LearningNav({
  current,
}: {
  current: (typeof PARTS)[number]["id"]
}) {
  const isOpen = usePageOpen()
  return (
    <nav
      aria-label="Learning campaign"
      className="flex w-fit gap-1 rounded-lg bg-muted p-1 text-sm"
    >
      {PARTS.filter(({ href }) => isOpen(href)).map(({ id, label, href }) => (
        <Link
          key={id}
          href={href}
          aria-current={id === current ? "page" : undefined}
          className={cn(
            "rounded-md px-3 py-1 font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
            id === current && "bg-background text-foreground shadow-sm"
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  )
}
