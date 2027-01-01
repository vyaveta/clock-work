import Link from "next/link"
import type { ReactNode } from "react"
import { cn } from "@/lib/utils"
import { linkTo } from "../lib/groups"
import type { Block, Inline } from "../lib/markdown"

const LINK = "font-medium text-primary underline-offset-4 hover:underline"

const inline = (parts: Inline[]): ReactNode =>
  parts.map((part, index) => {
    switch (part.type) {
      case "text":
        return <span key={index}>{part.text}</span>
      case "code":
        return (
          <code
            key={index}
            className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em] break-words"
          >
            {part.text}
          </code>
        )
      case "bold":
        return (
          <strong key={index} className="font-semibold text-foreground">
            {inline(part.inline)}
          </strong>
        )
      case "italic":
        return <em key={index}>{inline(part.inline)}</em>
      case "link": {
        const to = linkTo(part.href)
        if (!to) return <span key={index}>{inline(part.inline)}</span>
        return to.away ? (
          <a
            key={index}
            href={to.href}
            target="_blank"
            rel="noreferrer"
            className={LINK}
          >
            {inline(part.inline)}
          </a>
        ) : (
          <Link key={index} href={to.href} className={LINK}>
            {inline(part.inline)}
          </Link>
        )
      }
    }
  })

const HEADINGS = ["h1", "h2", "h3", "h4", "h5", "h6"] as const
const LOOKS = [
  "",
  "border-t pt-8 text-xl first:border-0 first:pt-0",
  "pt-2 text-base",
  "pt-1 text-sm",
]

function one(block: Block, key: number): ReactNode {
  switch (block.type) {
    case "heading": {
      const Heading = HEADINGS[block.level - 1]
      return (
        <Heading
          key={key}
          id={block.id}
          className={cn(
            "scroll-mt-20 font-semibold tracking-tight text-foreground",
            LOOKS[Math.min(block.level - 1, 3)]
          )}
        >
          {inline(block.inline)}
        </Heading>
      )
    }
    case "paragraph":
      return <p key={key}>{inline(block.inline)}</p>
    case "quote":
      return (
        <blockquote
          key={key}
          className="border-l-2 border-primary/50 pl-4 text-muted-foreground"
        >
          {inline(block.inline)}
        </blockquote>
      )
    case "list": {
      const List = block.ordered ? "ol" : "ul"
      return (
        <List
          key={key}
          start={block.ordered ? block.start : undefined}
          className={cn(
            "space-y-1.5 pl-5 marker:text-muted-foreground",
            block.ordered ? "list-decimal" : "list-disc"
          )}
        >
          {block.items.map((item, index) => (
            <li key={index} className="space-y-2 pl-1">
              {item.map(one)}
            </li>
          ))}
        </List>
      )
    }
    case "table":
      return (
        <div key={key} className="overflow-x-auto rounded-lg border">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-muted/50">
              <tr>
                {block.head.map((cell, index) => (
                  <th key={index} className="px-3 py-2 font-medium">
                    {inline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r} className="border-t">
                  {row.map((cell, c) => (
                    <td key={c} className="min-w-32 px-3 py-2 align-top">
                      {inline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    case "code":
      return (
        <pre
          key={key}
          className="overflow-x-auto rounded-lg border bg-muted/50 p-3 font-mono text-xs leading-relaxed"
        >
          <code>{block.text}</code>
        </pre>
      )
    case "rule":
      // Every part has a line over it already.
      return null
  }
}

/** A file, as it reads. Its title is on the page already. */
export const DocText = ({ blocks }: { blocks: Block[] }) => (
  <article className="max-w-3xl min-w-0 space-y-4 text-[0.925rem] leading-relaxed break-words">
    {blocks
      .filter((block) => !(block.type === "heading" && block.level === 1))
      .map(one)}
  </article>
)
