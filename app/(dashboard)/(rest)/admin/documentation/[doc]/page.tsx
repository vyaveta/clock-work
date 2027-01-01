import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeftIcon } from "lucide-react"
import { DocText } from "@/features/docs/components/doc-text"
import { GUIDES } from "@/features/docs/components/visual/guides"
import { textOf } from "@/features/docs/lib/markdown"
import { docAt } from "@/features/docs/server/library"
import { isAdmin } from "@/lib/account-policy"
import { requireAuth } from "@/lib/auth-utils"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Documentation" }

export default async function AdminDocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ doc: string }>
  searchParams: Promise<{ view?: string | string[] }>
}) {
  const session = await requireAuth()
  // For anyone else the page doesn't exist.
  if (!(await isAdmin(session.user.id))) notFound()
  const [{ doc: address }, { view }] = await Promise.all([params, searchParams])
  const doc = await docAt(address)
  if (!doc) notFound()

  const VisualGuide = GUIDES[doc.name]
  const hasVisual = doc.hasVisual && VisualGuide !== undefined
  const isVisual = hasVisual && view !== "text"
  const parts = doc.blocks.flatMap((block) =>
    block.type === "heading" && block.level === 2 ? [block] : []
  )
  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      <Link
        href="/admin/documentation"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeftIcon aria-hidden className="size-4" />
        Documentation
      </Link>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {doc.title}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {isVisual
              ? "How it works, why it was built this way, and the catches"
              : `${doc.minutes} min read`}
          </p>
        </div>
        {hasVisual && (
          <nav
            aria-label="How to read it"
            className="flex rounded-lg border bg-muted/50 p-0.5"
          >
            {(
              [
                ["Visual guide", doc.href, isVisual],
                ["Text", `${doc.href}?view=text`, !isVisual],
              ] as const
            ).map(([label, href, isOn]) => (
              <Link
                key={label}
                href={href}
                aria-current={isOn ? "page" : undefined}
                className={cn(
                  "rounded-md px-3 py-1 text-sm",
                  isOn
                    ? "bg-background font-medium shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {label}
              </Link>
            ))}
          </nav>
        )}
      </header>
      {isVisual ? (
        <VisualGuide />
      ) : (
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_15rem]">
          <DocText blocks={doc.blocks} />
          {parts.length > 1 && (
            <nav
              aria-label="On this page"
              className="sticky top-6 hidden max-h-[calc(100dvh-6rem)] self-start overflow-y-auto border-l pl-4 text-sm lg:block"
            >
              <p className="mb-2 font-medium">On this page</p>
              <ul className="space-y-1.5">
                {parts.map(({ id, inline }) => (
                  <li key={id}>
                    <a
                      href={`#${id}`}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      {textOf(inline)}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </div>
      )}
    </div>
  )
}
