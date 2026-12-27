"use client"

import { Suspense } from "react"
import { useRouter } from "next/navigation"
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query"
import { ErrorBoundary } from "react-error-boundary"
import { toast } from "sonner"
import { ErrorState } from "@/components/error/error-state"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { AdminTabs } from "@/features/admin/components/admin-tabs"
import { Section } from "@/features/settings/components/section"
import { cn } from "@/lib/utils"
import { useTRPC } from "@/trpc/client"
import { hiddenBy } from "../lib/hidden"
import { ALWAYS_OPEN, HIDEABLE, pageAt } from "../lib/pages"

/** Admin panel, "Pages": which pages only admins have. */
export const PagesPanel = () => (
  <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
    <header className="min-w-0">
      <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        Hide a page and only admins have it: for everyone else it is gone from
        the sidebar, and its address leads nowhere. Nothing people made there is
        deleted, and showing it again puts it back where each of them had it.
      </p>
    </header>
    <AdminTabs />
    <ErrorBoundary
      fallback={<ErrorState compact title="The pages couldn't load" />}
    >
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
        <Pages />
      </Suspense>
    </ErrorBoundary>
  </div>
)

function Pages() {
  const trpc = useTRPC()
  const router = useRouter()
  const queryClient = useQueryClient()
  const { data: hidden } = useSuspenseQuery(trpc.pages.hidden.queryOptions())
  const set = useMutation(
    trpc.pages.setHidden.mutationOptions({
      onSuccess: async ({ page, hidden }) => {
        await queryClient.invalidateQueries(trpc.pages.pathFilter())
        // The signs in the sidebar come with the layout.
        router.refresh()
        const { title } = pageAt(page)!
        toast.success(
          hidden
            ? `${title} is hidden from users`
            : `Everyone has ${title} again`
        )
      },
      onError: (error) =>
        toast.error("That wasn't changed", { description: error.message }),
    })
  )

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <Section
        title="Pages"
        description="Turn one off to hide it from everyone but admins. It counts at once."
      >
        <ul className="divide-y">
          {HIDEABLE.map(({ page, also }) => {
            const { url, title, icon: Icon } = page
            const by = hiddenBy(url, hidden)
            // A part of a campaign that is hidden as a whole.
            const parent = by && by !== url ? pageAt(by)?.title : undefined
            const isPart = url.split("/").length > 3
            const id = `page:${url}`
            const isSaving = set.isPending && set.variables.page === url
            const isOn = isSaving ? !set.variables.hidden : !by
            return (
              <li
                key={url}
                className={cn(
                  "flex items-center gap-3 py-3 pr-5 pl-5",
                  isPart && "pl-11"
                )}
              >
                <Icon
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground"
                />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <label htmlFor={id} className="text-sm font-medium">
                      {title}
                    </label>
                    {!isOn && (
                      <Badge
                        variant="outline"
                        className="border-amber-500/40 text-amber-800 dark:text-amber-300"
                      >
                        {parent ? `Hidden with ${parent}` : "Hidden"}
                      </Badge>
                    )}
                  </p>
                  {also && (
                    <p
                      id={`${id}:also`}
                      className="mt-0.5 text-sm text-muted-foreground"
                    >
                      {also}
                    </p>
                  )}
                </div>
                <Switch
                  id={id}
                  checked={isOn}
                  disabled={!!parent || set.isPending}
                  aria-describedby={also ? `${id}:also` : undefined}
                  onCheckedChange={(on) =>
                    set.mutate({ page: url, hidden: !on })
                  }
                />
              </li>
            )
          })}
        </ul>
      </Section>

      <Section
        title="Always there"
        description="These can't be hidden, so nobody gets locked out."
      >
        {ALWAYS_OPEN.map(({ title, why }) => (
          <div key={title} className="px-5 py-3">
            <p className="text-sm font-medium">{title}</p>
            <p className="mt-0.5 text-sm text-muted-foreground">{why}</p>
          </div>
        ))}
      </Section>
    </div>
  )
}
