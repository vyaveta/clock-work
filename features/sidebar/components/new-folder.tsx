"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { addFolder, itemFor, MAX_NAME, newId, type Layout } from "../lib/layout"
import { useSidebarView } from "./sidebar-context"

/** Makes a folder and puts pages in it. Opened from the sidebar itself, and from Settings, "Sidebar". */
export function NewFolderDialog({
  open,
  onClose,
  page,
  returnTo,
  onMake,
}: {
  open: boolean
  onClose: () => void
  /** Already ticked: the page they were on their way to put in one. */
  page?: string
  /** The id of what has the focus afterwards. */
  returnTo: string
  /** What to do with the new layout. Without it, it is only saved. */
  onMake?: (made: Layout, title: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        data-pika="ask"
        className="sm:max-w-sm"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          const back =
            document.getElementById(returnTo) ??
            document.getElementById(`add:${page}`)
          back?.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle>New folder</DialogTitle>
          <DialogDescription>
            Pages move here from where they are now. You can move them again at
            any time.
          </DialogDescription>
        </DialogHeader>
        <FolderForm page={page} onClose={onClose} onMake={onMake} />
      </DialogContent>
    </Dialog>
  )
}

/** On its own, so that it starts empty each time the dialog opens. */
function FolderForm({
  page,
  onClose,
  onMake,
}: {
  page?: string
  onClose: () => void
  onMake?: (made: Layout, title: string) => void
}) {
  const { layout, change } = useSidebarView()
  const [title, setTitle] = useState("")
  const [chosen, setChosen] = useState<string[]>(page ? [page] : [])
  const places = [
    ...layout.sections.map((one) => ({ from: one.title, pages: one.pages })),
    { from: "Not in your sidebar", pages: layout.away },
  ]

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        // The sidebar's dialog is inside other parts of the page, which have no business with this.
        event.stopPropagation()
        const name = title.trim()
        if (!name || !chosen.length) return
        const made = addFolder(layout, newId(), name, chosen)
        if (onMake) onMake(made, name)
        else change(made)
        onClose()
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="folder-name">Name</Label>
        <Input
          id="folder-name"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Work"
          maxLength={MAX_NAME}
          autoComplete="off"
          autoFocus
        />
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">What goes in it</legend>
        <ul className="max-h-[min(18rem,40svh)] divide-y overflow-y-auto rounded-lg border">
          {places.flatMap(({ from, pages }) =>
            pages.map((placed) => {
              const { title, icon: Icon } = itemFor(placed)
              return (
                <li key={placed.page}>
                  <Label className="flex cursor-pointer items-center gap-2.5 px-3 py-2 font-normal hover:bg-muted/60">
                    <Checkbox
                      checked={chosen.includes(placed.page)}
                      onCheckedChange={(on) =>
                        setChosen((all) =>
                          on === true
                            ? [...all, placed.page]
                            : all.filter((one) => one !== placed.page)
                        )
                      }
                    />
                    <Icon
                      aria-hidden
                      className="size-4 shrink-0 text-muted-foreground"
                    />
                    <span className="min-w-0 flex-1 truncate">{title}</span>
                    {from && (
                      <span className="max-w-[45%] shrink-0 truncate text-xs text-muted-foreground">
                        {from}
                      </span>
                    )}
                  </Label>
                </li>
              )
            })
          )}
        </ul>
      </fieldset>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={!title.trim() || !chosen.length}>
          Make the folder
        </Button>
      </DialogFooter>
    </form>
  )
}
