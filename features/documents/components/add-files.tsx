"use client"

import { useEffect, useId, useRef, useState } from "react"
import { FilePlus2Icon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { Connected } from "@/features/databases/server/connected"
import { formatCount } from "@/features/executions/limits"
import { Meter } from "@/features/learning/components/figures"
import { cn } from "@/lib/utils"
import { dismissAdding, useAdding, type Adding } from "../client/adding"
import { ACCEPTED } from "../client/read"
import { filesProblem, type FileLimits } from "../limits"

const DOING: Record<Adding["phase"], string> = {
  waiting: "Waiting for the one before it",
  reading: "Reading it",
  sending: "Keeping its text in your database",
  failed: "",
}

/** Files on their way in, and why one couldn't be added. */
function OnTheirWay() {
  const adding = useAdding()
  if (!adding.length) return null
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {adding.map(({ key, name, phase, part, problem }) => (
        <li key={key} className="flex items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="truncate text-sm font-medium">{name}</p>
            {phase === "failed" ? (
              <p role="alert" className="text-sm text-destructive">
                {problem}
              </p>
            ) : (
              <>
                <p className="text-xs text-muted-foreground" role="status">
                  {DOING[phase]}
                  {phase !== "waiting" && ` · ${Math.round(part * 100)}%`}
                </p>
                {phase !== "waiting" && (
                  <Meter
                    value={part * 100}
                    label={`${DOING[phase]}: ${name}`}
                    className="h-1.5"
                  />
                )}
              </>
            )}
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => dismissAdding(key)}
            aria-label={
              phase === "failed" ? `Dismiss ${name}` : `Stop adding ${name}`
            }
          >
            <XIcon />
          </Button>
        </li>
      ))}
    </ul>
  )
}

const count = (number: number, word: string) =>
  `${formatCount(number)} ${word}${number === 1 ? "" : "s"}`

/** "Up to 10 files, with up to 50 pages each" */
const roomText = ({ files, pages }: FileLimits) => {
  const long = pages === null ? null : `up to ${count(pages, "page")} each`
  if (files === null) return long ? `Files with ${long}` : "Files of any length"
  const many = `Up to ${count(files, "file")}`
  return long ? `${many}, with ${long}` : `${many} of any length`
}

const hasFiles = (event: DragEvent) =>
  event.dataTransfer?.types.includes("Files") ?? false

/** Where files are dropped or picked, and how many still fit. Anywhere on the page will do for dropping them. */
export function AddFiles({
  limits,
  used,
  databases,
  onPick,
}: {
  limits: FileLimits
  used: number
  databases: Connected[]
  /** `credentialId`: the database that was picked. Null: the usual one. */
  onPick: (files: File[], credentialId: string | null) => void
}) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const adding = useAdding().filter(({ phase }) => phase !== "failed").length
  const full = filesProblem(used + adding, limits)
  const off = limits.files === 0
  const place =
    databases.find((database) => database.id === picked) ?? databases[0]

  const pick = useRef<(files: File[]) => void>(() => {})
  useEffect(() => {
    pick.current = (files) => {
      if (files.length) onPick(files, picked)
    }
  })
  // A file dropped beside the box would otherwise open in place of the app.
  useEffect(() => {
    let left = 0
    const drag = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      setOver(true)
      window.clearTimeout(left)
      left = window.setTimeout(() => setOver(false), 200)
    }
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      setOver(false)
      pick.current([...(event.dataTransfer?.files ?? [])])
    }
    window.addEventListener("dragover", drag)
    window.addEventListener("drop", drop)
    return () => {
      window.clearTimeout(left)
      window.removeEventListener("dragover", drag)
      window.removeEventListener("drop", drop)
    }
  }, [])

  return (
    <div className="space-y-3">
      <div
        className={cn(
          "flex flex-col items-center gap-3 rounded-xl border border-dashed bg-card px-4 py-8 text-center transition-colors",
          over && !full && "border-primary bg-primary/5"
        )}
      >
        <FilePlus2Icon aria-hidden className="size-8 text-muted-foreground" />
        <div className="space-y-1">
          <p className="font-medium">
            {full
              ? off
                ? "Adding files is switched off"
                : "No room for another file"
              : over
                ? "Let go to add it"
                : "Drop a PDF or Word file here"}
          </p>
          <p id={id} className="text-sm text-balance text-muted-foreground">
            {(off
              ? `An admin switched it off for this account.${used ? " You can still talk about the files you have." : ""}`
              : full) ??
              `${roomText(limits)}. The file stays on this device, and only its text is kept.`}
          </p>
        </div>
        <Button
          onClick={() => input.current?.click()}
          disabled={full !== null}
          aria-describedby={id}
        >
          Choose files
        </Button>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          accept={ACCEPTED}
          onChange={(event) => {
            pick.current([...(event.target.files ?? [])])
            // So the same file can be picked again.
            event.target.value = ""
          }}
        />
        {databases.length > 1 && (
          <div className="flex flex-wrap items-center justify-center gap-2 text-sm text-muted-foreground">
            <span id={`${id}-place`}>Kept in</span>
            <Select value={place.id} onValueChange={setPicked}>
              <SelectTrigger size="sm" aria-labelledby={`${id}-place`}>
                <SelectValue data-pika="private" />
              </SelectTrigger>
              <SelectContent data-pika="private">
                {databases.map((database) => (
                  <SelectItem key={database.id} value={database.id}>
                    {database.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
      <OnTheirWay />
    </div>
  )
}
