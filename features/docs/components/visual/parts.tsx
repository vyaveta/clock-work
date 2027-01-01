import type { ReactNode } from "react"
import { HelpCircleIcon, LightbulbIcon, TriangleAlertIcon } from "lucide-react"

export type PartId = { id: string; title: string }

/** A guide: its parts, and a list of them to jump to. */
export const Guide = ({
  parts,
  children,
}: {
  /** The id and the title of each. */
  parts: readonly (readonly [string, string])[]
  children: ReactNode
}) => (
  <div className="grid grid-cols-1 gap-10 2xl:grid-cols-[13rem_minmax(0,1fr)]">
    <nav
      aria-label="On this page"
      className="self-start text-sm max-2xl:rounded-xl max-2xl:border max-2xl:p-4 2xl:sticky 2xl:top-6 2xl:max-h-[calc(100dvh-6rem)] 2xl:overflow-y-auto"
    >
      <ol className="space-y-1.5 gap-x-8 sm:columns-2 lg:columns-3 2xl:columns-auto">
        {parts.map(([id, title], index) => (
          <li key={id}>
            <a
              href={`#${id}`}
              className="flex gap-2 text-muted-foreground hover:text-foreground"
            >
              <span className="w-5 shrink-0 text-right tabular-nums opacity-60">
                {index + 1}
              </span>
              {title}
            </a>
          </li>
        ))}
      </ol>
    </nav>
    <div className="min-w-0 space-y-14">{children}</div>
  </div>
)

export function Part({
  id,
  title,
  lead,
  children,
}: PartId & { lead: ReactNode; children: ReactNode }) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-20 space-y-5 border-t pt-10 first:border-0 first:pt-0"
    >
      <div className="max-w-3xl">
        <h2
          id={`${id}-title`}
          className="text-xl font-semibold tracking-tight sm:text-2xl"
        >
          {title}
        </h2>
        <p className="mt-2 leading-relaxed text-muted-foreground">{lead}</p>
      </div>
      {children}
    </section>
  )
}

const NOTES = {
  why: [HelpCircleIcon, "Why"],
  way: [LightbulbIcon, "Why this way"],
  catch: [TriangleAlertIcon, "The catch"],
} as const

/** Why, why in this way, and what is still wrong with it. */
export const Reasons = ({
  why,
  way,
  catch: caught,
}: Record<keyof typeof NOTES, ReactNode>) => (
  <dl className="grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-3">
    {(
      [
        ["why", why],
        ["way", way],
        ["catch", caught],
      ] as const
    ).map(([kind, text]) => {
      const [Icon, label] = NOTES[kind]
      return (
        <div key={kind}>
          <dt className="flex items-center gap-1.5 text-sm font-medium">
            <Icon
              aria-hidden
              className={
                kind === "catch"
                  ? "size-4 text-destructive"
                  : "size-4 text-primary"
              }
            />
            {label}
          </dt>
          <dd className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            {text}
          </dd>
        </div>
      )
    })}
  </dl>
)

export const Code = ({ children }: { children: ReactNode }) => (
  <code className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em] break-words">
    {children}
  </code>
)

export const Table = ({
  label,
  head,
  rows,
}: {
  label: string
  head: string[]
  rows: ReactNode[][]
}) => (
  <div className="overflow-x-auto rounded-xl border">
    <table aria-label={label} className="w-full text-left text-sm">
      <thead className="bg-muted/50">
        <tr>
          {head.map((cell) => (
            <th key={cell} scope="col" className="px-3 py-2.5 font-medium">
              {cell}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, r) => (
          <tr key={r} className="border-t">
            {row.map((cell, c) =>
              c ? (
                <td
                  key={c}
                  className="min-w-40 px-3 py-2.5 align-top leading-relaxed text-muted-foreground"
                >
                  {cell}
                </td>
              ) : (
                <th
                  key={c}
                  scope="row"
                  className="min-w-36 px-3 py-2.5 align-top font-medium"
                >
                  {cell}
                </th>
              )
            )}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
)
