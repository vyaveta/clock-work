import { useId, type ReactNode } from "react"
import {
  CheckIcon,
  EyeIcon,
  HandIcon,
  LockKeyholeIcon,
  TriangleAlertIcon,
  type LucideIcon,
} from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * The drawings of the visual guides: boxes with arrows, and who tells what to whom. They are made of plain data, so
 * they can be changed without a drawing program, follow the theme, and can be read by a screen reader.
 */

/** What is in a box. Never only a colour: each has a sign and a word too. */
export type Tone = "plain" | "readable" | "locked" | "stop" | "done" | "waits"
const TONES: Record<Tone, string> = {
  plain: "border-border bg-card",
  readable:
    "border-amber-500/50 bg-amber-50 dark:border-amber-400/40 dark:bg-amber-950/40",
  locked: "border-primary/50 bg-accent text-accent-foreground",
  stop: "border-destructive/50 bg-destructive/5",
  done: "border-primary/50 bg-accent text-accent-foreground",
  waits:
    "border-amber-500/50 bg-amber-50 dark:border-amber-400/40 dark:bg-amber-950/40",
}
const SIGNS: Partial<Record<Tone, [LucideIcon, string]>> = {
  readable: [EyeIcon, "Readable"],
  locked: [LockKeyholeIcon, "Locked"],
  stop: [TriangleAlertIcon, "Stops here"],
  done: [CheckIcon, "Done"],
  waits: [HandIcon, "Waits for you"],
}

const SAFETY: [Exclude<Tone, "plain">, string][] = [
  ["readable", "someone could read it there"],
  ["locked", "useless without a key"],
  ["stop", "goes no further"],
]

/** What the signs mean. Each guide says it in its own words. */
export const Legend = ({ of = SAFETY }: { of?: typeof SAFETY }) => (
  <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
    {of.map(([tone, text]) => {
      const [Icon, label] = SIGNS[tone]!
      return (
        <li key={tone} className="flex items-center gap-1.5">
          <span
            className={cn(
              "grid size-5 place-items-center rounded border",
              TONES[tone]
            )}
          >
            <Icon aria-hidden className="size-3" />
          </span>
          {label}: {text}
        </li>
      )
    })}
  </ul>
)

/** A drawing that is wider than a phone scrolls inside its own frame. */
function Frame({
  label,
  caption,
  children,
}: {
  label: string
  caption?: ReactNode
  children: ReactNode
}) {
  return (
    <figure className="min-w-0 overflow-hidden rounded-xl border bg-muted/20">
      <div
        role="group"
        aria-label={label}
        tabIndex={0}
        className="overflow-x-auto p-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset sm:p-5"
      >
        {children}
      </div>
      {caption && (
        <figcaption className="border-t px-4 py-2.5 text-sm text-muted-foreground sm:px-5">
          {caption}
        </figcaption>
      )}
    </figure>
  )
}

/* Boxes and arrows. */

export type Box = {
  id: string
  x: number
  y: number
  w: number
  h: number
  title: string
  text?: string
  tone?: Tone
  /** A question, with a way out for each answer. */
  asks?: boolean
}
type Side = "top" | "bottom" | "left" | "right"
export type Arrow = {
  from: string
  to: string
  label?: string
  /** Sides it leaves from and arrives at. From the bottom to the top when not said. */
  sides?: [Side, Side]
  dashed?: boolean
}

const spot = ({ x, y, w, h }: Box, side: Side): [number, number] =>
  side === "top"
    ? [x + w / 2, y]
    : side === "bottom"
      ? [x + w / 2, y + h]
      : side === "left"
        ? [x, y + h / 2]
        : [x + w, y + h / 2]

const isUpright = (side: Side) => side === "top" || side === "bottom"

/** Only straight lines and right angles, and where the label stands. */
function route(from: Box, to: Box, [out, into]: [Side, Side]) {
  const [x1, y1] = spot(from, out)
  const [x2, y2] = spot(to, into)
  if (isUpright(out) && isUpright(into)) {
    const middle = (y1 + y2) / 2
    return {
      path: `M${x1} ${y1}V${middle}H${x2}V${y2}`,
      at: [x1 === x2 ? x1 : x2, x1 === x2 ? middle : (middle + y2) / 2 - 4],
    }
  }
  if (!isUpright(out) && !isUpright(into)) {
    const middle = (x1 + x2) / 2
    return {
      path: `M${x1} ${y1}H${middle}V${y2}H${x2}`,
      at: [y1 === y2 ? middle : (middle + x2) / 2, y2 - 10],
    }
  }
  return isUpright(out)
    ? { path: `M${x1} ${y1}V${y2}H${x2}`, at: [(x1 + x2) / 2, y2 - 10] }
    : { path: `M${x1} ${y1}H${x2}V${y2}`, at: [(x1 + x2) / 2, y1 - 10] }
}

export function Diagram({
  label,
  caption,
  width,
  height,
  boxes,
  arrows,
}: {
  label: string
  caption?: ReactNode
  width: number
  height: number
  boxes: Box[]
  arrows: Arrow[]
}) {
  const head = useId()
  const at = new Map(boxes.map((box) => [box.id, box]))
  return (
    <Frame label={label} caption={caption}>
      <div className="relative mx-auto" style={{ width, height }}>
        <svg
          aria-hidden
          width={width}
          height={height}
          className="absolute inset-0 text-muted-foreground"
        >
          <marker
            id={head}
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="7"
            markerHeight="7"
            orient="auto"
          >
            <path d="M0 0 8 4 0 8z" fill="currentColor" />
          </marker>
          {arrows.map(
            ({ from, to, sides = ["bottom", "top"], dashed }, index) => (
              <path
                key={index}
                d={route(at.get(from)!, at.get(to)!, sides).path}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeDasharray={dashed ? "5 4" : undefined}
                markerEnd={`url(#${head})`}
              />
            )
          )}
        </svg>
        <ol>
          {boxes.map(
            ({ id, x, y, w, h, title, text, tone = "plain", asks }) => {
              const sign = SIGNS[tone]
              const Icon = sign?.[0]
              return (
                <li
                  key={id}
                  style={{ left: x, top: y, width: w, height: h }}
                  className={cn(
                    "absolute flex flex-col justify-center border px-3 py-2 text-center",
                    asks ? "rounded-3xl border-dashed" : "rounded-lg",
                    TONES[tone]
                  )}
                >
                  <span className="flex items-center justify-center gap-1.5 text-[0.8125rem] leading-snug font-medium">
                    {Icon && <Icon aria-hidden className="size-3.5 shrink-0" />}
                    {title}
                    {sign && <span className="sr-only">({sign[1]})</span>}
                  </span>
                  {text && (
                    <span className="mt-0.5 text-xs leading-snug opacity-75">
                      {text}
                    </span>
                  )}
                  <span className="sr-only">
                    {arrows
                      .filter(({ from }) => from === id)
                      .map(
                        (arrow) =>
                          `${arrow.label ? `${arrow.label}: ` : "Then "}${at.get(arrow.to)!.title}. `
                      )}
                  </span>
                </li>
              )
            }
          )}
        </ol>
        {arrows.map(
          ({ from, to, sides = ["bottom", "top"], label: says }, index) => {
            if (!says) return null
            const [x, y] = route(at.get(from)!, at.get(to)!, sides).at
            return (
              <span
                key={index}
                aria-hidden
                style={{ left: x, top: y }}
                className="absolute -translate-x-1/2 -translate-y-1/2 rounded bg-background px-1.5 text-xs whitespace-nowrap text-muted-foreground"
              >
                {says}
              </span>
            )
          }
        )}
      </div>
    </Frame>
  )
}

/* Who tells what to whom, from top to bottom. */

export type Step =
  | {
      from: number
      to: number
      says: string
      detail?: string
      tone?: Tone
    }
  | { at: number; does: string; detail?: string; tone?: Tone }
  | { part: string }

export function Sequence({
  label,
  caption,
  lanes,
  steps,
}: {
  label: string
  caption?: ReactNode
  lanes: { name: string; about: string }[]
  steps: Step[]
}) {
  const columns = { gridTemplateColumns: `repeat(${lanes.length}, 1fr)` }
  let count = 0
  return (
    <Frame label={label} caption={caption}>
      <div className="relative" style={{ minWidth: lanes.length * 178 }}>
        <div aria-hidden className="absolute inset-0 grid" style={columns}>
          {lanes.map(({ name }) => (
            <span
              key={name}
              className="mx-auto mt-4 w-0 border-l border-dashed border-muted-foreground/40"
            />
          ))}
        </div>
        <div className="relative mb-4 grid gap-x-3" style={columns}>
          {lanes.map(({ name, about }) => (
            <div
              key={name}
              className="rounded-lg border bg-card px-2 py-1.5 text-center"
            >
              <p className="text-sm font-medium">{name}</p>
              <p className="text-xs text-muted-foreground">{about}</p>
            </div>
          ))}
        </div>
        <ol className="relative space-y-3.5">
          {steps.map((step, index) => {
            if ("part" in step)
              return (
                <li key={index} className="pt-2">
                  <p className="rounded-md bg-muted px-3 py-1 text-center text-xs font-medium">
                    {step.part}
                  </p>
                </li>
              )
            count++
            const isOwn = "at" in step
            const from = isOwn ? step.at : Math.min(step.from, step.to)
            const span = isOwn ? 1 : Math.abs(step.from - step.to) + 1
            const sign = step.tone && SIGNS[step.tone]
            const Icon = sign?.[0]
            const text = (
              <span
                className={cn(
                  "inline-block max-w-full rounded-lg border px-2.5 py-1.5 text-center",
                  TONES[step.tone ?? "plain"],
                  isOwn && !step.tone && "bg-muted"
                )}
              >
                <span className="flex items-center justify-center gap-1.5 text-[0.8125rem] leading-snug font-medium">
                  <span className="text-xs font-normal tabular-nums opacity-70">
                    {count}
                  </span>
                  {Icon && <Icon aria-hidden className="size-3.5 shrink-0" />}
                  {isOwn ? step.does : step.says}
                  {sign && <span className="sr-only">({sign[1]})</span>}
                </span>
                {step.detail && (
                  <span className="mt-0.5 block text-xs leading-snug opacity-75">
                    {step.detail}
                  </span>
                )}
              </span>
            )
            return (
              <li key={index} className="grid" style={columns}>
                <div
                  style={{
                    gridColumn: `${from + 1} / span ${span}`,
                    marginInline: isOwn ? 4 : `${50 / span}%`,
                  }}
                  className="text-center"
                >
                  <span className="sr-only">
                    {isOwn
                      ? `${lanes[step.at].name}: `
                      : `${lanes[step.from].name} to ${lanes[step.to].name}: `}
                  </span>
                  {isOwn ? (
                    text
                  ) : (
                    <>
                      <span className="block px-3">{text}</span>
                      <span
                        aria-hidden
                        className="relative mt-1.5 block h-2 text-muted-foreground"
                      >
                        <span className="absolute inset-x-0 top-1/2 border-t-[1.5px] border-current" />
                        <svg
                          viewBox="0 0 8 8"
                          className={cn(
                            "absolute top-[1px] size-2",
                            step.to > step.from
                              ? "right-0"
                              : "left-0 rotate-180"
                          )}
                        >
                          <path d="M0 0 8 4 0 8z" fill="currentColor" />
                        </svg>
                      </span>
                    </>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      </div>
    </Frame>
  )
}
