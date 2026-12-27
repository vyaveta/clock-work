"use client"

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useOptimistic,
  useTransition,
} from "react"
import { toast } from "sonner"
import { changeFocus } from "@/features/welcome/actions"
import type { Focus } from "@/features/welcome/lib/focus"
import { changeSidebar, markFavourite } from "../actions"
import { setFavourite, templateFor, without, type Layout } from "../lib/layout"
import { hiddenBy, isHidden } from "../lib/hidden"
import type { SidebarView } from "../server/sidebar"

type Shared = SidebarView & {
  /** Shows a change at once and saves it. It goes back to how it was if that fails. */
  change: (layout: Layout) => void
  mark: (page: string, on: boolean) => void
  startFrom: (focus: Focus) => void
  isSaving: boolean
}

const Context = createContext<Shared | null>(null)

/** Hands the sidebar to everything around and in the pages, so a change made in one place shows in all of them. */
export function SidebarViewProvider({
  view,
  children,
}: {
  view: SidebarView
  children: React.ReactNode
}) {
  const [shown, show] = useOptimistic(
    view,
    (now, next: Partial<SidebarView>) => ({ ...now, ...next })
  )
  const [isSaving, startSaving] = useTransition()

  const save = useCallback(
    (next: Partial<SidebarView>, send: () => Promise<string | null>) =>
      startSaving(async () => {
        show(next)
        const problem = await send().catch(
          () => "Check your connection and try again."
        )
        if (problem)
          toast.error("Your sidebar was not changed", { description: problem })
      }),
    [show]
  )

  const shared = useMemo<Shared>(
    () => ({
      ...shown,
      isSaving,
      change: (layout) =>
        save({ layout, isOwn: true }, () => changeSidebar(layout)),
      mark: (page, on) =>
        save({ layout: setFavourite(shown.layout, page, on) }, () =>
          markFavourite(page, on)
        ),
      startFrom: (focus) => {
        const template = templateFor(focus, shown.isAdmin)
        const { favourites } = shown.layout
        const layout = without(
          { ...template, favourites },
          shown.isAdmin ? [] : shown.hidden
        )
        save({ focus, layout, isOwn: false }, () => changeFocus(focus))
      },
    }),
    [shown, isSaving, save]
  )
  return <Context value={shared}>{children}</Context>
}

export function useSidebarView(): Shared {
  const shared = useContext(Context)
  if (!shared) throw new Error("There is no sidebar around this")
  return shared
}

const NOBODY = { hidden: [] as string[], isAdmin: false }

/** Whether the person can open a page, by its address. Outside the app's own pages everything counts as open. */
export function usePageOpen() {
  const { hidden, isAdmin } = useContext(Context) ?? NOBODY
  return useCallback(
    (path: string) => isAdmin || !isHidden(path, hidden),
    [hidden, isAdmin]
  )
}

/** For an admin: the page that is hidden from everyone else, when `path` is on it. */
export function useHiddenPage(path: string) {
  const { hidden, isAdmin } = useContext(Context) ?? NOBODY
  return isAdmin ? hiddenBy(path, hidden) : undefined
}

/** A link or button to another page. It isn't there while an admin has that page hidden. */
export function WhenOpen({
  page,
  children,
}: {
  page: string
  children: React.ReactNode
}) {
  return usePageOpen()(page) ? children : null
}
