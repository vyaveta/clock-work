"use client"

import { usePathname, useSearchParams } from "next/navigation"
import { EyeOffIcon, StarIcon } from "lucide-react"
import Link from "next/link"
import { openItem } from "@/components/layout/sidebar-lists"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { pagesOf } from "../lib/pages"
import { useHiddenPage, usePageOpen, useSidebarView } from "./sidebar-context"

/** In the page header: puts the page that is open among the favourites, or takes it out. */
export function FavouriteButton() {
  const { layout, isAdmin, mark } = useSidebarView()
  const isOpen = usePageOpen()
  const pathname = usePathname()
  const item = openItem(
    pagesOf(isAdmin),
    pathname,
    useSearchParams().get("tab")
  )
  if (!item || !isOpen(item.url)) return null
  const on = layout.favourites.includes(item.url)
  const label = on
    ? `Remove ${item.title} from favourites`
    : `Add ${item.title} to favourites`
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      onClick={() => mark(item.url, !on)}
      aria-label={label}
      aria-pressed={on}
      title={label}
      className="shrink-0 text-muted-foreground hover:text-foreground"
    >
      <StarIcon className={cn(on && "fill-amber-400 text-amber-500")} />
    </Button>
  )
}

/** Tells an admin that nobody else can open the page they are on. */
export function HiddenMark() {
  const page = useHiddenPage(usePathname())
  if (!page) return null
  return (
    <Link
      href="/admin/pages"
      title="Hidden from everyone but admins. Change it in the admin panel."
      className="flex shrink-0 items-center gap-1.5 rounded-md bg-amber-500/12 px-2 py-1 text-xs font-medium text-amber-800 outline-none hover:bg-amber-500/20 focus-visible:ring-3 focus-visible:ring-ring/50 dark:text-amber-300"
    >
      <EyeOffIcon aria-hidden className="size-3.5" />
      <span>
        Hidden<span className="hidden sm:inline"> from users</span>
      </span>
    </Link>
  )
}
