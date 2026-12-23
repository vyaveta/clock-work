import { useMemo, type ReactNode } from "react"
import { cn } from "@/lib/utils"
import {
  parseInline,
  parseMarkdown,
  type Block,
  type Inline,
} from "../lib/markdown"

/** How plain words are drawn. A page can have something of its own in them, like the number of a source. */
type Show = (text: string) => ReactNode
const asIs: Show = (text) => text

const inline = (parts: Inline[], show: Show = asIs): ReactNode =>
  parts.map((part, index) => {
    if (part.type === "bold")
      return <strong key={index}>{show(part.text)}</strong>
    if (part.type === "italic") return <em key={index}>{show(part.text)}</em>
    if (part.type === "code")
      return (
        <code
          key={index}
          className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]"
        >
          {part.text}
        </code>
      )
    if (part.type === "link")
      return (
        <a
          key={index}
          href={part.href}
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-2"
        >
          {part.text}
        </a>
      )
    return <span key={index}>{show(part.text)}</span>
  })

function block(item: Block, key: number, show: Show) {
  if (item.type === "heading") {
    const Heading = item.level === 2 ? "h3" : item.level === 3 ? "h4" : "h5"
    return (
      <Heading
        key={key}
        className={cn("font-semibold", item.level === 2 && "pt-1 text-base")}
      >
        {inline(item.inline, show)}
      </Heading>
    )
  }
  if (item.type === "paragraph")
    return <p key={key}>{inline(item.inline, show)}</p>
  if (item.type === "quote")
    return (
      <blockquote key={key} className="border-l-2 pl-3 text-muted-foreground">
        {inline(item.inline, show)}
      </blockquote>
    )
  if (item.type === "list") {
    const List = item.ordered ? "ol" : "ul"
    return (
      <List
        key={key}
        className={cn(
          "space-y-1 pl-5",
          item.ordered ? "list-decimal" : "list-disc"
        )}
      >
        {item.items.map((parts, index) => (
          <li key={index}>{inline(parts, show)}</li>
        ))}
      </List>
    )
  }
  if (item.type === "table")
    return (
      <div key={key} className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr>
              {item.head.map((cell, index) => (
                <th key={index} className="border-b px-2 py-1.5 font-medium">
                  {inline(cell, show)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {item.rows.map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) => (
                  <td key={c} className="border-b px-2 py-1.5 align-top">
                    {inline(cell, show)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  return (
    <pre
      key={key}
      className="overflow-x-auto rounded-lg border bg-muted/50 p-3 font-mono text-xs leading-relaxed"
    >
      <code>{item.text}</code>
    </pre>
  )
}

/** One line of an AI's text: bold, italics, code and links, but no blocks. */
export function InlineText({ text }: { text: string }) {
  return <>{inline(parseInline(text))}</>
}

/** An AI's Markdown, drawn as elements (never as HTML). */
export function Markdown({
  source,
  className,
  show = asIs,
}: {
  source: string
  className?: string
  show?: Show
}) {
  const blocks = useMemo(() => parseMarkdown(source), [source])
  return (
    <div
      className={cn("space-y-3 text-sm leading-relaxed break-words", className)}
    >
      {blocks.map((item, index) => block(item, index, show))}
    </div>
  )
}
