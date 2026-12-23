"use client"

import {
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type KeyboardEvent,
} from "react"
import Link from "next/link"
import {
  ArrowDownIcon,
  ArrowUpIcon,
  DownloadIcon,
  GripVerticalIcon,
  KeyRoundIcon,
  MicIcon,
  PlayIcon,
  PlusIcon,
  RotateCcwIcon,
  SlidersHorizontalIcon,
  SquareIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { CostBadge } from "@/features/credentials/components/cost-badge"
import { Section } from "@/features/settings/components/section"
import type { CredentialType } from "@/lib/generated/prisma/enums"
import { cn } from "@/lib/utils"
import { hurdleOf } from "../../client/hurdle"
import { removeKokoro, startKokoro, useKokoro } from "../../client/kokoro"
import type { PikaSetup } from "../../hooks/use-pika-setup"
import { inUse, reorder, turnOff, turnOn } from "../../lib/arrange"
import { linkFor, type Link as ServiceLink } from "../../lib/chain"
import {
  SERVICES,
  type Job,
  type ListedJob,
  type ServiceId,
} from "../../services"
import type { Slot } from "../../settings"
import { KeyPicker, ModelPicker, VoicePicker } from "./pickers"
import { ServiceLogo } from "./service-logo"
import { useReorder } from "./use-reorder"
import { useTrial } from "./use-trial"

/** Where a key for a service is saved. Afterwards it is turned on for the job it was needed for. */
export const keyHref = (credential: CredentialType, job: Job, id: ServiceId) =>
  `/credentials/new?type=${credential}&for=${job}:${id}`

/** Getting Kokoro's voice onto this device, and how far that is. */
export function KokoroDownload() {
  const { phase, progress, problem } = useKokoro()
  if (phase === "loading")
    return (
      <div className="w-full max-w-60 space-y-1.5" role="status">
        <Progress
          value={progress * 100}
          aria-label="Downloading Kokoro's voice"
          className="h-1.5"
        />
        <p className="text-xs text-muted-foreground">
          {progress < 1
            ? `Downloading, ${Math.round(progress * 100)}%`
            : "Getting it ready…"}
        </p>
      </div>
    )
  return (
    <div className="space-y-1.5">
      <Button
        size="sm"
        variant="outline"
        onClick={() => void startKokoro().catch(() => {})}
      >
        <DownloadIcon />
        {phase === "failed" ? "Try the download again" : "Download, 95 MB"}
      </Button>
      {problem && <p className="text-xs text-destructive">{problem}</p>}
    </div>
  )
}

/** What a service needs before it can be used, as a button that takes care of it. */
function Fix({
  job,
  link,
  kind,
  setup,
}: {
  job: ListedJob
  link: ServiceLink
  kind: string
  setup: PikaSetup
}) {
  const { service } = link
  if (kind === "key")
    return (
      <Button asChild size="sm" variant="outline">
        <Link href={keyHref(service.credential!, job, service.id)}>
          <KeyRoundIcon />
          Add the key
        </Link>
      </Button>
    )
  if (kind === "resting")
    return (
      <Button
        size="sm"
        variant="outline"
        onClick={() => setup.wake(job, service.id)}
      >
        <RotateCcwIcon />
        Use it now
      </Button>
    )
  return kind === "download" ? <KokoroDownload /> : null
}

const TRY: Record<ListedJob, { label: string; icon: typeof PlayIcon }> = {
  think: { label: "Say hello", icon: PlayIcon },
  listen: { label: "Try it", icon: MicIcon },
  speak: { label: "Hear it", icon: PlayIcon },
}

function UsedRow({
  job,
  link,
  setup,
  place,
  count,
  grip,
  style,
  dragged,
  onMove,
  onChange,
}: {
  job: ListedJob
  link: ServiceLink
  setup: PikaSetup
  place: number
  count: number
  grip: ComponentProps<"button">
  style?: CSSProperties
  dragged: boolean
  onMove: (to: number) => void
  onChange: (update: Partial<Slot>) => void
}) {
  const [open, setOpen] = useState(false)
  const { trial, start, stop } = useTrial(job, setup)
  // Its download changes what can be done with it.
  useKokoro()
  const { service, slot, key } = link
  const hurdle = hurdleOf(job, link, setup.settings.language)
  const { label, icon: TryIcon } = TRY[job]
  const busy = trial.phase === "busy"
  const canTry = !hurdle || /^(resting|silent)$/.test(hurdle.kind)
  const details = `${job}-${service.id}`

  const arrows = (event: KeyboardEvent) => {
    const by = { ArrowUp: -1, ArrowDown: 1 }[event.key]
    if (!by) return
    event.preventDefault()
    onMove(place + by)
  }

  return (
    <li
      style={style}
      className={cn(
        "bg-card",
        dragged && "rounded-xl shadow-lg ring-1 ring-foreground/10"
      )}
    >
      <div className="flex items-center gap-3 py-3 pr-4 pl-2">
        <button
          type="button"
          {...grip}
          onKeyDown={arrows}
          data-grip={service.id}
          disabled={count < 2}
          aria-label={`Move ${service.name}, number ${place + 1} of ${count}`}
          title="Drag to change the order, or use the arrow keys"
          className={cn(
            "flex h-9 w-6 shrink-0 touch-none items-center justify-center rounded-md text-muted-foreground/60 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:invisible",
            dragged ? "cursor-grabbing" : "cursor-grab"
          )}
        >
          <GripVerticalIcon className="size-4" />
        </button>
        <span
          aria-hidden
          className="w-4 shrink-0 text-center text-sm text-muted-foreground tabular-nums"
        >
          {place + 1}
        </span>
        <ServiceLogo service={service} />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
            {service.name}
            <CostBadge cost={service.cost} />
          </p>
          <p
            className={cn(
              "mt-0.5 text-xs",
              hurdle
                ? "text-amber-700 dark:text-amber-400"
                : "text-muted-foreground"
            )}
          >
            {hurdle ? (
              hurdle.text
            ) : key ? (
              <span data-pika="private">{key.name}</span>
            ) : (
              service.about
            )}
          </p>
        </div>
        {canTry && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => (busy ? stop() : void start(link))}
            aria-label={
              busy ? `Stop ${service.name}` : `${label}: ${service.name}`
            }
          >
            {busy ? <SquareIcon className="fill-current" /> : <TryIcon />}
            <span className="hidden sm:inline">{busy ? "Stop" : label}</span>
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-expanded={open}
          aria-controls={details}
          onClick={() => setOpen(!open)}
          aria-label={`Options for ${service.name}`}
          title="Options"
        >
          <SlidersHorizontalIcon />
        </Button>
      </div>

      {(hurdle || trial.phase !== "idle") && (
        <div className="space-y-2 pr-4 pb-3 pl-[7.5rem]">
          {hurdle && (
            <Fix job={job} link={link} kind={hurdle.kind} setup={setup} />
          )}
          {trial.text && (
            <p
              role="status"
              className={cn(
                "text-xs break-words",
                trial.phase === "failed"
                  ? "text-destructive"
                  : "text-muted-foreground"
              )}
            >
              {trial.text}
            </p>
          )}
        </div>
      )}

      {open && (
        <div
          id={details}
          className="space-y-4 border-t border-dashed py-4 pr-4 pl-4 sm:pl-[7.5rem]"
        >
          <p className="text-xs text-muted-foreground">
            {`${service.about}. ${service.note ?? ""}`}
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {key && (
              <KeyPicker
                service={service}
                keys={setup.keys}
                used={key}
                onChange={onChange}
              />
            )}
            {(key || !service.credential) && (
              <>
                <ModelPicker
                  job={job}
                  service={service}
                  slot={slot}
                  keyId={key?.id ?? null}
                  onChange={onChange}
                />
                {job === "speak" && (
                  <VoicePicker
                    service={service}
                    slot={slot}
                    keyId={key?.id ?? null}
                    language={setup.settings.language}
                    onChange={onChange}
                  />
                )}
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="xs"
              disabled={place === 0}
              onClick={() => onMove(place - 1)}
            >
              <ArrowUpIcon />
              Use it earlier
            </Button>
            <Button
              variant="outline"
              size="xs"
              disabled={place === count - 1}
              onClick={() => onMove(place + 1)}
            >
              <ArrowDownIcon />
              Use it later
            </Button>
            {service.id === "kokoro" && hurdle?.kind !== "download" && (
              <Button
                variant="ghost"
                size="xs"
                onClick={() => void removeKokoro()}
              >
                Remove it from this device
              </Button>
            )}
            <Button
              variant="ghost"
              size="xs"
              onClick={() => onChange({ on: false })}
            >
              Stop using it
            </Button>
          </div>
        </div>
      )}
    </li>
  )
}

/** One that could be used as well. */
function SpareRow({
  job,
  link,
  setup,
  onUse,
}: {
  job: ListedJob
  link: ServiceLink
  setup: PikaSetup
  onUse: () => void
}) {
  const { service } = link
  const hurdle = hurdleOf(job, link, setup.settings.language)
  const needsKey = hurdle?.kind === "key"
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <ServiceLogo service={service} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          {service.name}
          <CostBadge cost={service.cost} />
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">{service.about}</p>
      </div>
      {needsKey ? (
        <Button asChild variant="outline" size="sm">
          <Link
            href={keyHref(service.credential!, job, service.id)}
            aria-label={`Add a key for ${service.name}`}
          >
            <KeyRoundIcon />
            Add key
          </Link>
        </Button>
      ) : hurdle?.kind === "here" ? (
        <span className="max-w-32 text-right text-xs text-muted-foreground">
          {hurdle.text}
        </span>
      ) : (
        <Button
          variant="outline"
          size="sm"
          onClick={onUse}
          aria-label={`Use ${service.name}`}
        >
          <PlusIcon />
          Use
        </Button>
      )}
    </li>
  )
}

/**
 * One job of Pika's and the services that can do it: those in use in the order they are tried, and the others below
 * them, one press away.
 */
export function ServiceList({
  job,
  title,
  description,
  nothing,
  setup,
}: {
  job: ListedJob
  title: string
  description: string
  /** What it means that none is in use. */
  nothing: string
  setup: PikaSetup
}) {
  const { settings, save, keys, statuses } = setup
  const known = { keys, statuses }
  const slots = settings[job]
  const used = inUse(slots)
  const [told, setTold] = useState("")
  const frame = useRef<HTMLDivElement>(null)
  const keep = (next: Slot[]) => save({ [job]: next })

  const nameOf = (slot: Slot) =>
    SERVICES[job].find(({ id }) => id === slot.service)?.name ?? ""

  const moveTo = (from: number, to: number) => {
    if (to < 0 || to >= used.length || to === from) return
    keep(reorder(slots, from, to))
    setTold(`${nameOf(used[from])} is number ${to + 1} now.`)
    // Moving a row takes the focus off its handle, and someone using the keyboard wants to press again.
    const grip = document.activeElement?.getAttribute("data-grip")
    if (grip)
      requestAnimationFrame(() =>
        frame.current
          ?.querySelector<HTMLElement>(`[data-grip="${grip}"]`)
          ?.focus()
      )
  }
  const { list, handle, styleOf, dragged } = useReorder(moveTo)

  const spare = SERVICES[job].flatMap((service) => {
    const slot = slots.find((item) => item.service === service.id)
    const link = slot && !slot.on ? linkFor(job, slot, known) : null
    return link ? [link] : []
  })
  // Whatever comes after one that never runs out only gets a turn where that one doesn't work.
  const endless = used.findIndex(
    (slot) =>
      SERVICES[job].find(({ id }) => id === slot.service)?.cost === "free"
  )

  return (
    <Section id={job} title={title} description={description}>
      <div ref={frame}>
        <p role="status" className="sr-only">
          {told}
        </p>
        {used.length ? (
          <ol ref={list} className="divide-y">
            {used.map((slot, place) => {
              const link = linkFor(job, slot, known)
              return (
                link && (
                  <UsedRow
                    key={slot.service}
                    job={job}
                    link={link}
                    setup={setup}
                    place={place}
                    count={used.length}
                    grip={handle(place)}
                    style={styleOf(place)}
                    dragged={dragged === place}
                    onMove={(to) => moveTo(place, to)}
                    onChange={(update) =>
                      keep(
                        update.on === false
                          ? turnOff(slots, slot.service)
                          : slots.map((item) =>
                              item.service === slot.service
                                ? { ...item, ...update }
                                : item
                            )
                      )
                    }
                  />
                )
              )
            })}
          </ol>
        ) : (
          <p className="px-5 py-4 text-sm text-muted-foreground">{nothing}</p>
        )}
        {endless >= 0 && endless < used.length - 1 && (
          <p className="border-t px-5 py-2.5 text-xs text-muted-foreground">
            {nameOf(used[endless])} never runs out, so what is below it is only
            used where it doesn&apos;t work.
          </p>
        )}
        {spare.length > 0 && (
          <div className="border-t bg-muted/40 pt-3 pb-1.5">
            <h3 className="flex items-center gap-1.5 px-5 text-xs font-medium text-muted-foreground">
              {used.length ? "Also available" : "Available"}
            </h3>
            <ul>
              {spare.map((link) => (
                <SpareRow
                  key={link.service.id}
                  job={job}
                  link={link}
                  setup={setup}
                  onUse={() => keep(turnOn(job, slots, link.service.id))}
                />
              ))}
            </ul>
          </div>
        )}
      </div>
    </Section>
  )
}
