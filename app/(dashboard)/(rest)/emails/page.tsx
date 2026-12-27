import Link from "next/link"
import { WhenOpen } from "@/features/sidebar/components/sidebar-context"
import { ChevronLeftIcon, ChevronRightIcon, HistoryIcon, MailIcon, WorkflowIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { requirePage } from "@/lib/page-access"
import { cn } from "@/lib/utils"
import { getSentEmails } from "@/features/executions/server/sent-emails"
import { hasEmailFilters, parseEmailFilters } from "@/features/executions/lib/email-filters"
import { EmailFilters } from "@/features/executions/components/history/email-filters"
import { SentEmailList } from "@/features/executions/components/history/sent-email-list"
import type { Metadata } from "next"

export const metadata: Metadata = { title: "Sent emails" }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

function Stat({ label, value, hint, tone }: { label: string; value: number; hint: string; tone?: string }) {
    return (
        <div className="px-5 py-4">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className={cn("mt-1 text-2xl font-semibold tabular-nums", tone)}>{value.toLocaleString()}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
        </div>
    )
}

export default async function SentEmailsPage({ searchParams }: Props) {
    const session = await requirePage("/emails")
    const rawParams = await searchParams
    const filters = parseEmailFilters(rawParams)
    const { items, total, all, sent, failed, sources, pageCount } = await getSentEmails(session.user.id, filters)
    const filtered = hasEmailFilters(filters)

    const pageHref = (page: number) => {
        const next = new URLSearchParams()
        for (const [key, value] of Object.entries(rawParams)) if (typeof value === "string" && key !== "page") next.set(key, value)
        if (page > 1) next.set("page", String(page))
        return `/emails${next.size ? `?${next}` : ""}`
    }

    return (
        <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Sent emails</h1>
                    <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                        Every email your workflows sent from your Gmail, and the ones that could not be sent. Open one to read it as it went out.
                    </p>
                </div>
                <WhenOpen page="/executions">
                    <Button variant="outline" asChild>
                        <Link href="/executions"><HistoryIcon className="size-4" />All runs</Link>
                    </Button>
                </WhenOpen>
            </header>

            <section className="grid grid-cols-3 divide-x rounded-xl border bg-card">
                <Stat label="Sent" value={sent} hint={filtered ? "Matching your filters" : "All time"} tone="text-primary" />
                <Stat label="Not sent" value={failed} hint={failed ? "Open one to see why" : "None failed"} tone={failed ? "text-destructive" : undefined} />
                <Stat label="Workflows" value={sources.length} hint="That sent email" />
            </section>

            {(all > 0 || filtered) && <EmailFilters counts={{ all, sent, failed }} sources={sources} />}

            <section className="overflow-hidden rounded-xl border bg-card">
                {items.length ? (
                    <SentEmailList items={items} />
                ) : (
                    <div className="flex flex-col items-center px-6 py-16 text-center">
                        <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                            <MailIcon className="size-6" />
                        </span>
                        <p className="mt-4 font-medium">{filtered ? "No emails match these filters" : "No emails sent yet"}</p>
                        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                            {filtered
                                ? "Try other days or another workflow, or clear a filter."
                                : "Add a Gmail step to a workflow. Each email it sends shows up here, with what it said."}
                        </p>
                        <Button variant="outline" className="mt-5" asChild>
                            <Link href={filtered ? "/emails" : "/workflows"}>{filtered ? "Clear filters" : <><WorkflowIcon className="size-4" />Open workflows</>}</Link>
                        </Button>
                    </div>
                )}

                {pageCount > 1 && (
                    <footer className="flex items-center justify-between gap-3 border-t px-5 py-3 text-sm text-muted-foreground">
                        <span>Page {filters.page} of {pageCount} · {total.toLocaleString()} emails</span>
                        <div className="flex gap-2">
                            <Button variant="outline" size="sm" asChild>
                                <Link href={pageHref(filters.page - 1)} aria-disabled={filters.page <= 1} className={cn(filters.page <= 1 && "pointer-events-none opacity-50")}>
                                    <ChevronLeftIcon className="size-4" />Newer
                                </Link>
                            </Button>
                            <Button variant="outline" size="sm" asChild>
                                <Link href={pageHref(filters.page + 1)} aria-disabled={filters.page >= pageCount} className={cn(filters.page >= pageCount && "pointer-events-none opacity-50")}>
                                    Older<ChevronRightIcon className="size-4" />
                                </Link>
                            </Button>
                        </div>
                    </footer>
                )}
            </section>
        </div>
    )
}
