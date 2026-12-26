"use client"

import { useState } from "react"
import {
  ArrowRightLeftIcon,
  ChevronsUpDownIcon,
  CloudIcon,
  FileCodeIcon,
  FileQuestionIcon,
  SquareFunctionIcon,
  TableIcon,
  type LucideIcon,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { cn } from "@/lib/utils"
import { useCodebase } from "../hooks/use-codebase"
import { nameOf } from "../lib/language"
import { labelOf } from "../lib/parts"
import type { RequestPath, Step } from "../lib/requests"
import { counted } from "../lib/say"
import { methodText, searchRequests, treeOf, type StepRow } from "../lib/steps"
import { pickedKey, requestName, type Picked } from "../lib/targets"
import { TALL } from "./diagram"

/** Entries that are listed at once. More are found by typing. */
const LISTED = 80

export function Method({ method }: { method: string }) {
  return (
    <Badge variant="secondary" className="shrink-0 font-mono text-[10px]">
      {methodText(method)}
    </Badge>
  )
}

function PickRequest({ current }: { current: RequestPath }) {
  const { graph, showRequest } = useCodebase()
  const [open, setOpen] = useState(false)
  const [words, setWords] = useState("")
  const found = searchRequests(graph.requests, words)
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        setWords("")
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          aria-label="Choose what to follow"
          className="h-auto min-h-9 max-w-full min-w-0 justify-between gap-3 py-1.5"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Method method={current.method} />
            <span className="truncate font-mono text-xs">{current.path}</span>
          </span>
          <ChevronsUpDownIcon className="shrink-0 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[min(28rem,calc(100vw-2rem))] p-0"
      >
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Find a page or an address"
            value={words}
            onValueChange={setWords}
          />
          <CommandList>
            <CommandEmpty>Nothing here has that in its name.</CommandEmpty>
            {found.slice(0, LISTED).map((request) => {
              const name = requestName(request)
              return (
                <CommandItem
                  key={name}
                  value={name}
                  onSelect={() => {
                    setOpen(false)
                    showRequest(name)
                  }}
                >
                  <Method method={request.method} />
                  <span className="min-w-0 truncate font-mono text-xs">
                    {request.path}
                  </span>
                </CommandItem>
              )
            })}
          </CommandList>
          {found.length > LISTED && (
            <p className="border-t px-3 py-2 text-xs text-muted-foreground">
              And {found.length - LISTED} more. Type to find them.
            </p>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  )
}

const ICONS: Record<Step["kind"], LucideIcon> = {
  item: SquareFunctionIcon,
  file: FileCodeIcon,
  table: TableIcon,
  service: CloudIcon,
  missing: FileQuestionIcon,
  request: ArrowRightLeftIcon,
}
const KINDS: Partial<Record<Step["kind"], string>> = {
  table: "Table",
  service: "Service",
  missing: "Not included",
  request: "Asks",
}

/** Lines that lead from a step to those that come of it. */
function Lead({ goesOn }: Pick<StepRow, "goesOn">) {
  return goesOn.map((more, at) => {
    const isOwn = at === goesOn.length - 1
    return (
      <span
        key={at}
        aria-hidden
        className="relative w-4 shrink-0 self-stretch sm:w-6"
      >
        {(more || isOwn) && (
          <span
            className={cn(
              "absolute top-0 left-2 border-l sm:left-3",
              more ? "bottom-0" : "h-5"
            )}
          />
        )}
        {isOwn && (
          <span className="absolute top-5 right-0 left-2 border-t sm:left-3" />
        )}
      </span>
    )
  })
}

/** What happens when someone opens a page or sends something, step by step. */
export function RequestView({ request }: { request: RequestPath }) {
  const { graph, picked, pick, showRequest } = useCodebase()
  const { steps } = request
  const on = picked && pickedKey(picked)
  const pickOf = ({ kind, name, file }: Step): Picked | null => {
    if (kind === "table" || kind === "service" || kind === "missing")
      return { kind, name }
    if (kind === "request" || file === undefined) return null
    const { path } = graph.files[file]
    // What has no name of its own goes by the name of its file.
    return kind === "file" || name === nameOf(path)
      ? { kind: "part", id: path }
      : { kind: "item", path, name }
  }
  return (
    <section
      aria-label="What happens in a request"
      className={cn(
        "min-h-[24rem] space-y-4 rounded-xl border bg-muted/20 p-3 sm:p-4 lg:overflow-y-auto",
        TALL
      )}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <PickRequest current={request} />
        <p className="text-xs text-muted-foreground">
          {counted(graph.requests.length, "way")} in, read from top to bottom
        </p>
      </div>
      <ol>
        {treeOf(request).map(({ index, goesOn, also }) => {
          const step = steps[index]
          const Icon = ICONS[step.kind]
          const target = pickOf(step)
          const isOn = target !== null && on === pickedKey(target)
          const kind = KINDS[step.kind]
          return (
            <li key={index} className="flex min-w-0">
              <Lead goesOn={goesOn} />
              <button
                type="button"
                aria-pressed={isOn}
                onClick={() =>
                  step.kind === "request"
                    ? showRequest(step.name)
                    : pick(target)
                }
                className={cn(
                  "my-1 flex min-w-0 flex-1 items-start gap-2 rounded-lg border bg-card px-3 py-2 text-left shadow-xs transition-colors outline-none hover:border-primary focus-visible:ring-3 focus-visible:ring-ring/50 sm:max-w-xl",
                  step.kind === "missing" &&
                    "border-dashed bg-transparent text-muted-foreground shadow-none",
                  isOn && "border-primary ring-2 ring-primary/50"
                )}
              >
                <Icon
                  aria-hidden
                  className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    {kind && (
                      <span className="text-[11px] text-muted-foreground">
                        {kind}
                      </span>
                    )}
                    <span className="min-w-0 text-[13px] leading-tight font-medium break-words">
                      {step.name}
                    </span>
                    {step.file !== undefined && step.kind !== "table" && (
                      <span className="min-w-0 truncate font-mono text-[11px] text-muted-foreground">
                        {labelOf(graph.files[step.file].path)}
                        {step.line ? `:${step.line}` : ""}
                      </span>
                    )}
                  </span>
                  {step.about && (
                    <span className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                      {step.about}
                    </span>
                  )}
                  {also.length > 0 && (
                    <span className="mt-0.5 block text-[11px] text-muted-foreground">
                      Also uses {also.map((at) => steps[at].name).join(", ")}
                    </span>
                  )}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
      {steps.length < 2 && (
        <p className="text-sm text-muted-foreground">
          Nothing else in the code you added happens here.
        </p>
      )}
    </section>
  )
}
