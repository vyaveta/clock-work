"use client"

import { useEffect, useId, useRef, useState } from "react"
import {
  ClipboardPasteIcon,
  FileCode2Icon,
  FolderCodeIcon,
  FolderIcon,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useIsClient } from "@/hooks/use-is-client"
import { cn } from "@/lib/utils"
import {
  canChooseFolder,
  canWalk,
  chooseFolder,
  draftFrom,
  fromDrop,
  fromInput,
  type Draft,
  type Entry,
} from "../client/gather"
import { filesFrom } from "../lib/paste"
import { filesText } from "../lib/say"

const hasFiles = (event: DragEvent) =>
  event.dataTransfer?.types.includes("Files") ?? false

/** Code or a readme as text. Which files are in it is worked out while it is typed. */
function PasteCode({
  onDraft,
  onBack,
}: {
  onDraft: (draft: Draft) => void
  onBack: () => void
}) {
  const id = useId()
  const [text, setText] = useState("")
  /** The name of the only file, once it was changed. */
  const [name, setName] = useState<string | null>(null)
  const files = filesFrom(text)
  const [only] = files.length === 1 ? files : []
  return (
    <form
      className="space-y-3 rounded-xl border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (!files.length) return
        onDraft(
          draftFrom(
            only ? [{ ...only, path: name?.trim() || only.path }] : files
          )
        )
      }}
    >
      <Label htmlFor={`${id}-text`}>Code or a readme</Label>
      <Textarea
        id={`${id}-text`}
        autoFocus
        value={text}
        onChange={(event) => setText(event.target.value)}
        spellCheck={false}
        placeholder="Paste it here. It can be one file, or many with their names above them."
        className="max-h-[50vh] min-h-56 font-mono text-xs"
      />
      {only && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Label htmlFor={`${id}-name`} className="font-normal">
            I read it as a file called
          </Label>
          <Input
            id={`${id}-name`}
            value={name ?? only.path}
            onChange={(event) => setName(event.target.value)}
            className="h-8 w-56 font-mono text-xs"
            maxLength={300}
          />
        </div>
      )}
      {files.length > 1 && (
        <p className="text-sm text-muted-foreground" role="status">
          I see {filesText(files.length)} in it:{" "}
          {files
            .slice(0, 4)
            .map(({ path }) => path)
            .join(", ")}
          {files.length > 4 && ` and ${files.length - 4} more`}.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onBack}>
          Cancel
        </Button>
        <Button type="submit" disabled={!files.length}>
          Continue
        </Button>
      </div>
    </form>
  )
}

/** Where code is dropped, chosen or pasted. Anywhere on the page will do for dropping it. */
export function AddCode({
  title = "Drop a folder or some files here",
  onEntries,
  onDraft,
}: {
  title?: string
  /** Files and folders that still have to be read. */
  onEntries: (entries: Entry[]) => void
  onDraft: (draft: Draft) => void
}) {
  const id = useId()
  const isClient = useIsClient()
  const files = useRef<HTMLInputElement>(null)
  const folder = useRef<HTMLInputElement>(null)
  const [isOver, setIsOver] = useState(false)
  const [isPasting, setIsPasting] = useState(false)

  const give = useRef<(entries: Entry[]) => void>(() => {})
  useEffect(() => {
    give.current = (entries) => {
      if (entries.length) onEntries(entries)
    }
  })
  // A file dropped beside the box would otherwise open in place of the app.
  useEffect(() => {
    let left = 0
    const drag = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      setIsOver(true)
      window.clearTimeout(left)
      left = window.setTimeout(() => setIsOver(false), 200)
    }
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      setIsOver(false)
      if (event.dataTransfer) give.current(fromDrop(event.dataTransfer))
    }
    window.addEventListener("dragover", drag)
    window.addEventListener("drop", drop)
    return () => {
      window.clearTimeout(left)
      window.removeEventListener("dragover", drag)
      window.removeEventListener("drop", drop)
    }
  }, [])

  const pickFolder = async () => {
    if (!canWalk()) return folder.current?.click()
    try {
      const entries = await chooseFolder()
      if (entries) onEntries(entries)
    } catch {
      toast.error("That folder couldn't be opened", {
        description: "Your browser may not allow it. Drop it on the page.",
      })
    }
  }

  if (isPasting)
    return <PasteCode onDraft={onDraft} onBack={() => setIsPasting(false)} />
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-4 rounded-xl border border-dashed bg-card px-4 py-8 text-center transition-colors",
        isOver && "border-primary bg-primary/5"
      )}
    >
      <FolderCodeIcon aria-hidden className="size-8 text-muted-foreground" />
      <div className="space-y-1">
        <p className="font-medium">{isOver ? "Let go to add it" : title}</p>
        <p
          id={id}
          className="max-w-xl text-sm text-balance text-muted-foreground"
        >
          Code in any language, or just a readme. It is only read, never run.
          Passwords, installed packages and pictures are left out by themselves.
          Zip files have to be unpacked first.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {/* Not every phone can hand over a folder. */}
        {isClient && canChooseFolder() && (
          <Button onClick={() => void pickFolder()} aria-describedby={id}>
            <FolderIcon />
            Choose a folder
          </Button>
        )}
        <Button
          variant="outline"
          onClick={() => files.current?.click()}
          aria-describedby={id}
        >
          <FileCode2Icon />
          Choose files
        </Button>
        <Button variant="outline" onClick={() => setIsPasting(true)}>
          <ClipboardPasteIcon />
          Paste code
        </Button>
      </div>
      <input
        ref={files}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          give.current(fromInput([...(event.target.files ?? [])]))
          // So the same file can be chosen again.
          event.target.value = ""
        }}
      />
      <input
        ref={(input) => {
          folder.current = input
          // React doesn't know this one.
          input?.setAttribute("webkitdirectory", "")
        }}
        type="file"
        hidden
        onChange={(event) => {
          give.current(fromInput([...(event.target.files ?? [])]))
          event.target.value = ""
        }}
      />
    </div>
  )
}
