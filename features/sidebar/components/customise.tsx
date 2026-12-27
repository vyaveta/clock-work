"use client"

import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from "react"
import {
  ArrowDownIcon,
  ArrowUpIcon,
  EllipsisIcon,
  EyeOffIcon,
  FolderIcon,
  FolderPlusIcon,
  GripVerticalIcon,
  PlusIcon,
  RotateCcwIcon,
  StarIcon,
} from "lucide-react"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Section as Card } from "@/features/settings/components/section"
import { NO_FOCUS, type Focus } from "@/features/welcome/lib/focus"
import { TemplatePicker } from "@/features/welcome/components/template-picker"
import { cn } from "@/lib/utils"
import {
  addSection,
  AWAY,
  changeSection,
  itemFor,
  MAX_NAME,
  MAX_SECTIONS,
  movePage,
  newId,
  placeOf,
  removeSection,
  renamePage,
  setFavourite,
  stepFavourite,
  stepPage,
  stepSection,
  type Layout,
  type Placed,
  type Section,
} from "../lib/layout"
import { pageAt } from "../lib/pages"
import { NewFolderDialog } from "./new-folder"
import { useHiddenPage, useSidebarView } from "./sidebar-context"

/** What a section is called. One without a heading is told apart by its first page. */
const nameOf = ({ title, pages }: Section, index: number) =>
  title ||
  (pages[0]
    ? `Section with ${itemFor(pages[0]).title}`
    : `Section ${index + 1}`)

const LOOKS = [
  { value: "list", label: "List, always in sight" },
  { value: "open", label: "Folder, open at first" },
  { value: "closed", label: "Folder, closed at first" },
] as const

/** Settings, "Sidebar": someone's own sidebar, one list per section. Everything here works without dragging. */
export function CustomiseSidebar() {
  const view = useSidebarView()
  const { layout, focus, isOwn, change, startFrom } = view
  const [said, say] = useState("")
  const [renaming, setRenaming] = useState<Placed | null>(null)
  const [template, setTemplate] = useState<Focus | null>(null)
  /** What to put in a folder that is being made, and what gets the focus after. */
  const [folder, setFolder] = useState<{ page?: string; returnTo: string }>({
    returnTo: "new-folder",
  })
  const [isMaking, setIsMaking] = useState(false)
  const makeFolder = (returnTo: string, page?: string) => {
    setFolder({ page, returnTo })
    setIsMaking(true)
  }
  const [drag, setDrag] = useState<{
    page: string
    to?: string
    before?: string
  } | null>(null)

  /** What to focus once a change is on the page: a row that moves to another list is a new one there. */
  const next = useRef<string[]>([])
  useEffect(() => {
    const ids = next.current
    if (!ids.length) return
    next.current = []
    for (const id of ids) {
      const element = document.getElementById(id)
      if (!element || (element as HTMLButtonElement).disabled) continue
      element.focus()
      if (element instanceof HTMLInputElement) element.select()
      return
    }
  }, [layout])

  const titleOf = (page: string) =>
    itemFor(placeOf(layout, page)?.item ?? { page }).title

  /** Makes a change, says it aloud for screen readers, and keeps the focus where it was. */
  const make = (made: Layout, words: string, ...focusOn: string[]) => {
    next.current = focusOn
    say(words)
    change(made)
  }

  const whereIs = (made: Layout, page: string) => {
    const place = placeOf(made, page)
    if (!place || place.id === AWAY) return "not in the sidebar"
    const index = made.sections.findIndex(({ id }) => id === place.id)
    return `${place.index + 1} of ${place.of} in ${nameOf(made.sections[index], index)}`
  }

  const step = (page: string, by: -1 | 1) => {
    const made = stepPage(layout, page, by)
    const keys = [`up:${page}`, `down:${page}`]
    make(
      made,
      `${titleOf(page)} is now ${whereIs(made, page)}`,
      ...(by < 0 ? keys : keys.reverse())
    )
  }

  const send = (page: string, to: string, before?: string) => {
    const made = movePage(layout, page, to, before)
    make(
      made,
      `${titleOf(page)} is now ${whereIs(made, page)}`,
      to === AWAY ? `add:${page}` : `menu:${page}`
    )
  }

  const star = (page: string, on: boolean, ...focusOn: string[]) =>
    make(
      setFavourite(layout, page, on),
      on
        ? `${titleOf(page)} is a favourite`
        : `${titleOf(page)} is no longer a favourite`,
      ...focusOn
    )

  const remove = (section: Section, index: number) => {
    const before = layout
    make(
      removeSection(layout, section.id),
      `${nameOf(section, index)} is removed`,
      "new-section"
    )
    toast.success(`“${nameOf(section, index)}” is removed`, {
      description: section.pages.length
        ? "Its pages are under Not in your sidebar."
        : undefined,
      action: { label: "Undo", onClick: () => change(before) },
    })
  }

  const drop = (event: DragEvent) => {
    event.preventDefault()
    if (drag?.to) send(drag.page, drag.to, drag.before)
    setDrag(null)
  }
  const over = (to: string, before?: string) => (event: DragEvent) => {
    if (!drag) return
    event.preventDefault()
    event.stopPropagation()
    if (drag.to !== to || drag.before !== before)
      setDrag({ page: drag.page, to, before })
  }

  const first = layout.sections[0]
  const last = layout.sections.at(-1)

  return (
    <div className="space-y-6">
      <p role="status" className="sr-only">
        {said}
      </p>

      <Card
        title="Favourites"
        description="Pages at the very top of your sidebar. The star in the header of a page adds it too."
      >
        {layout.favourites.length ? (
          <ul className="divide-y" aria-label="Favourites">
            {layout.favourites.map((page, index) => {
              const { title, icon: Icon } = itemFor(
                placeOf(layout, page)?.item ?? { page }
              )
              const move = (by: -1 | 1) => {
                const keys = [`fav-up:${page}`, `fav-down:${page}`]
                make(
                  stepFavourite(layout, page, by),
                  `${title} is now ${index + by + 1} of ${layout.favourites.length} in Favourites`,
                  ...(by < 0 ? keys : keys.reverse())
                )
              }
              return (
                <li
                  key={page}
                  className="flex items-center gap-1 py-1.5 pr-2 pl-4"
                >
                  <PageName page={page} title={title} icon={<Icon />} />
                  <Star
                    title={title}
                    on
                    onChange={() =>
                      star(page, false, `star:${page}`, `add:${page}`)
                    }
                  />
                  <Steps
                    id={(way) => `fav-${way}:${page}`}
                    title={title}
                    up={index > 0}
                    down={index < layout.favourites.length - 1}
                    onStep={move}
                  />
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="px-5 py-4 text-sm text-muted-foreground">
            None yet. Press the star beside a page below.
          </p>
        )}
      </Card>

      <section className="space-y-3">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0 flex-1 basis-64">
            <h2 className="font-medium">Folders and sections</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Move pages with the arrows
              <span className="hidden sm:inline"> or by dragging them</span>.
              The menu beside each one has more.
            </p>
          </div>
          {isOwn && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setTemplate(focus ?? NO_FOCUS)}
            >
              <RotateCcwIcon />
              Reset
            </Button>
          )}
        </header>

        {layout.sections.map((section, index) => (
          <section
            key={section.id}
            aria-label={nameOf(section, index)}
            onDragOver={over(section.id)}
            onDrop={drop}
            className={cn(
              "overflow-hidden rounded-xl border bg-card",
              drag?.to === section.id && !drag.before && "border-primary"
            )}
          >
            <SectionBar
              section={section}
              name={nameOf(section, index)}
              isFirst={index === 0}
              isLast={section === last}
              onTitle={(title) =>
                change(changeSection(layout, section.id, { title }))
              }
              onLook={(look) =>
                make(
                  changeSection(layout, section.id, {
                    fold: look === "list" ? undefined : look,
                  }),
                  `${nameOf(section, index)} is changed`,
                  `section-menu:${section.id}`
                )
              }
              onStep={(by) => {
                const keys = [
                  `section-up:${section.id}`,
                  `section-down:${section.id}`,
                ]
                make(
                  stepSection(layout, section.id, by),
                  `${nameOf(section, index)} is now section ${index + by + 1} of ${layout.sections.length}`,
                  ...(by < 0 ? keys : keys.reverse())
                )
              }}
              onRemove={() => remove(section, index)}
            />
            {section.pages.length ? (
              <ul className="divide-y">
                {section.pages.map((placed, at) => {
                  const { page } = placed
                  const { title, icon: Icon } = itemFor(placed)
                  const isFavourite = layout.favourites.includes(page)
                  return (
                    <li
                      key={page}
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = "move"
                        event.dataTransfer.setData("text/plain", title)
                        setDrag({ page })
                      }}
                      onDragEnd={() => setDrag(null)}
                      onDragOver={over(section.id, page)}
                      className={cn(
                        "flex items-center gap-1 py-1.5 pr-2 pl-4 sm:cursor-grab sm:pl-2",
                        drag?.page === page && "opacity-50",
                        drag?.to === section.id &&
                          drag.before === page &&
                          "shadow-[inset_0_2px_0_var(--primary)]"
                      )}
                    >
                      <GripVerticalIcon
                        aria-hidden
                        className="hidden size-4 shrink-0 text-muted-foreground/60 sm:block"
                      />
                      <PageName page={page} title={title} icon={<Icon />} />
                      <Star
                        id={`star:${page}`}
                        title={title}
                        on={isFavourite}
                        onChange={(on) => star(page, on, `star:${page}`)}
                      />
                      <Steps
                        id={(way) => `${way}:${page}`}
                        title={title}
                        up={section !== first || at > 0}
                        down={section !== last || at < section.pages.length - 1}
                        onStep={(by) => step(page, by)}
                      />
                      <PageMenu
                        page={page}
                        title={title}
                        layout={layout}
                        inSection={section.id}
                        onMove={(to) => send(page, to)}
                        onNewFolder={() => makeFolder(`menu:${page}`, page)}
                        onRename={() => setRenaming(placed)}
                      />
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="px-5 py-3 text-sm text-muted-foreground">
                Nothing here, so your sidebar leaves it out.
              </p>
            )}
          </section>
        ))}

        <div className="flex flex-wrap gap-2">
          <Button
            id="new-folder"
            disabled={layout.sections.length >= MAX_SECTIONS}
            onClick={() => makeFolder("new-folder")}
          >
            <FolderPlusIcon />
            New folder
          </Button>
          <Button
            id="new-section"
            variant="outline"
            disabled={layout.sections.length >= MAX_SECTIONS}
            onClick={() => {
              const id = newId()
              make(
                addSection(layout, id, "New section"),
                "A new section is added",
                `section-title:${id}`
              )
            }}
          >
            <PlusIcon />
            New section
          </Button>
        </div>
      </section>

      <Card
        title="Not in your sidebar"
        description="Still there when you open them from another page, or ask Pika. Add one back at any time."
      >
        <div onDragOver={over(AWAY)} onDrop={drop}>
          {layout.away.length ? (
            <ul className="divide-y" aria-label="Not in your sidebar">
              {layout.away.map((placed) => {
                const { page } = placed
                const { title, icon: Icon } = itemFor(placed)
                return (
                  <li
                    key={page}
                    className="flex items-center gap-1 py-1.5 pr-2 pl-4"
                  >
                    <PageName page={page} title={title} icon={<Icon />} />
                    <Star
                      id={`star:${page}`}
                      title={title}
                      on={layout.favourites.includes(page)}
                      onChange={(on) => star(page, on, `star:${page}`)}
                    />
                    <AddMenu
                      page={page}
                      title={title}
                      layout={layout}
                      onAdd={(to) => send(page, to)}
                      onNewFolder={() => makeFolder(`menu:${page}`, page)}
                    />
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="px-5 py-4 text-sm text-muted-foreground">
              Every page is in your sidebar.
            </p>
          )}
        </div>
      </Card>

      <TemplatePicker
        onPick={(focus) => (isOwn ? setTemplate(focus) : startFrom(focus))}
      />

      <AlertDialog
        open={template !== null}
        onOpenChange={(open) => !open && setTemplate(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Start again from the template?</AlertDialogTitle>
            <AlertDialogDescription>
              Your own sections, names and order are replaced by it. Your
              favourites stay.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep mine</AlertDialogCancel>
            <AlertDialogAction onClick={() => template && startFrom(template)}>
              Use the template
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <NewFolderDialog
        open={isMaking}
        onClose={() => setIsMaking(false)}
        page={folder.page}
        returnTo={folder.returnTo}
        onMake={(made, title) => make(made, `The folder ${title} is added`)}
      />

      <RenameDialog
        placed={renaming}
        onClose={() => setRenaming(null)}
        onSave={(page, name) => {
          const made = renamePage(layout, page, name)
          make(
            made,
            `It is now called ${itemFor(placeOf(made, page)!.item).title}`,
            `menu:${page}`
          )
        }}
      />
    </div>
  )
}

function PageName({
  page,
  title,
  icon,
}: {
  page: string
  title: string
  icon: ReactNode
}) {
  const own = pageAt(page)?.title
  const isShut = useHiddenPage(page) !== undefined
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2.5 text-sm [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground">
      {icon}
      <span className="min-w-0">
        <span className="block truncate">{title}</span>
        {(isShut || (own && own !== title)) && (
          <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
            {isShut && (
              <>
                <EyeOffIcon aria-hidden className="size-3 shrink-0" />
                <span className="truncate">Hidden from users</span>
              </>
            )}
            {own !== title && !isShut && (
              <span className="truncate">{own}</span>
            )}
          </span>
        )}
      </span>
    </span>
  )
}

function Star({
  id,
  title,
  on,
  onChange,
}: {
  id?: string
  title: string
  on: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <Button
      id={id}
      variant="ghost"
      size="icon-sm"
      aria-pressed={on}
      aria-label={`${title} is a favourite`}
      title={on ? "Remove from favourites" : "Add to favourites"}
      onClick={() => onChange(!on)}
      className="shrink-0 text-muted-foreground"
    >
      <StarIcon className={cn(on && "fill-amber-400 text-amber-500")} />
    </Button>
  )
}

function Steps({
  id,
  title,
  up,
  down,
  onStep,
}: {
  id: (way: "up" | "down") => string
  title: string
  up: boolean
  down: boolean
  onStep: (by: -1 | 1) => void
}) {
  return (
    <>
      <Button
        id={id("up")}
        variant="ghost"
        size="icon-sm"
        disabled={!up}
        onClick={() => onStep(-1)}
        aria-label={`Move ${title} up`}
        title="Move up"
        className="shrink-0 text-muted-foreground"
      >
        <ArrowUpIcon />
      </Button>
      <Button
        id={id("down")}
        variant="ghost"
        size="icon-sm"
        disabled={!down}
        onClick={() => onStep(1)}
        aria-label={`Move ${title} down`}
        title="Move down"
        className="shrink-0 text-muted-foreground"
      >
        <ArrowDownIcon />
      </Button>
    </>
  )
}

/** Runs what was picked once the menu is gone, so that the menu doesn't take the focus back from it. */
function useAfterMenu() {
  const picked = useRef<(() => void) | null>(null)
  return {
    pick: (then: () => void) => () => {
      picked.current = then
    },
    onCloseAutoFocus: (event: Event) => {
      const then = picked.current
      if (!then) return
      event.preventDefault()
      picked.current = null
      then()
    },
  }
}

function PageMenu({
  page,
  title,
  layout,
  inSection,
  onMove,
  onNewFolder,
  onRename,
}: {
  page: string
  title: string
  layout: Layout
  inSection: string
  onMove: (to: string) => void
  onNewFolder: () => void
  onRename: () => void
}) {
  const { pick, onCloseAutoFocus } = useAfterMenu()
  const others = layout.sections
    .map((section, index) => ({ id: section.id, name: nameOf(section, index) }))
    .filter(({ id }) => id !== inSection)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          id={`menu:${page}`}
          variant="ghost"
          size="icon-sm"
          aria-label={`More for ${title}`}
          title="More"
          className="shrink-0 text-muted-foreground"
        >
          <EllipsisIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-56"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DropdownMenuItem onSelect={pick(onRename)}>Rename…</DropdownMenuItem>
        <DropdownMenuItem onSelect={pick(() => onMove(AWAY))}>
          Take out of the sidebar
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Move to</DropdownMenuLabel>
        {others.map(({ id, name }) => (
          <DropdownMenuItem key={id} onSelect={pick(() => onMove(id))}>
            <span className="truncate">{name}</span>
          </DropdownMenuItem>
        ))}
        {layout.sections.length < MAX_SECTIONS && (
          <DropdownMenuItem onSelect={pick(onNewFolder)}>
            <FolderPlusIcon />
            New folder…
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function AddMenu({
  page,
  title,
  layout,
  onAdd,
  onNewFolder,
}: {
  page: string
  title: string
  layout: Layout
  onAdd: (to: string) => void
  onNewFolder: () => void
}) {
  const { pick, onCloseAutoFocus } = useAfterMenu()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          id={`add:${page}`}
          variant="outline"
          size="sm"
          aria-label={`Add ${title} to the sidebar`}
          className="shrink-0"
        >
          <PlusIcon />
          Add
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-56"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DropdownMenuLabel>Add to</DropdownMenuLabel>
        {layout.sections.map((section, index) => (
          <DropdownMenuItem
            key={section.id}
            onSelect={pick(() => onAdd(section.id))}
          >
            <span className="truncate">{nameOf(section, index)}</span>
          </DropdownMenuItem>
        ))}
        {layout.sections.length < MAX_SECTIONS && (
          <DropdownMenuItem onSelect={pick(onNewFolder)}>
            <FolderPlusIcon />
            New folder…
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function SectionBar({
  section,
  name,
  isFirst,
  isLast,
  onTitle,
  onLook,
  onStep,
  onRemove,
}: {
  section: Section
  name: string
  isFirst: boolean
  isLast: boolean
  onTitle: (title: string) => void
  onLook: (look: (typeof LOOKS)[number]["value"]) => void
  onStep: (by: -1 | 1) => void
  onRemove: () => void
}) {
  const { id, title, fold } = section
  const { pick, onCloseAutoFocus } = useAfterMenu()
  return (
    <div className="flex items-center gap-1 border-b bg-muted/40 py-2 pr-2 pl-2">
      {fold && (
        <FolderIcon
          role="img"
          aria-label="Folder"
          className="ml-2 size-4 shrink-0 text-muted-foreground"
        />
      )}
      <Input
        // Starts anew when the title is changed somewhere else, such as by a reset.
        key={title}
        id={`section-title:${id}`}
        defaultValue={title}
        maxLength={MAX_NAME}
        placeholder={fold ? "More" : "No heading"}
        aria-label={`Heading of ${name}`}
        onBlur={(event) => {
          const wanted = event.target.value.trim()
          if (wanted !== title) onTitle(wanted)
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur()
          if (event.key === "Escape") {
            event.currentTarget.value = title
            event.currentTarget.blur()
          }
        }}
        className="h-8 flex-1 border-transparent bg-transparent px-2 font-medium hover:border-input dark:bg-transparent"
      />
      <Steps
        id={(way) => `section-${way}:${id}`}
        title={`the section ${name}`}
        up={!isFirst}
        down={!isLast}
        onStep={onStep}
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            id={`section-menu:${id}`}
            variant="ghost"
            size="icon-sm"
            aria-label={`More for the section ${name}`}
            title="More"
            className="shrink-0 text-muted-foreground"
          >
            <EllipsisIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-60"
          onCloseAutoFocus={onCloseAutoFocus}
        >
          <DropdownMenuLabel>Show it as</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={fold ?? "list"}>
            {LOOKS.map(({ value, label }) => (
              <DropdownMenuRadioItem
                key={value}
                value={value}
                onSelect={pick(() => onLook(value))}
              >
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={pick(onRemove)}>
            Remove this {fold ? "folder" : "section"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

function RenameDialog({
  placed,
  onClose,
  onSave,
}: {
  placed: Placed | null
  onClose: () => void
  onSave: (page: string, name: string) => void
}) {
  const own = placed && pageAt(placed.page)?.title
  return (
    <Dialog open={placed !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="sm:max-w-sm"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (placed) document.getElementById(`menu:${placed.page}`)?.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle>Rename {own}</DialogTitle>
          <DialogDescription>
            Only in your own sidebar. Leave it empty for its usual name.
          </DialogDescription>
        </DialogHeader>
        {placed && (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault()
              const name = new FormData(event.currentTarget).get("name")
              onSave(placed.page, String(name ?? ""))
              onClose()
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="page-name">Name</Label>
              <Input
                id="page-name"
                name="name"
                defaultValue={itemFor(placed).title}
                placeholder={own ?? undefined}
                maxLength={MAX_NAME}
                autoComplete="off"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit">Save</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
