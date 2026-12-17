import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

/** A titled card of settings, shared by every section of the Settings page. */
export function Section({ id, title, description, children }: { id?: string; title: string; description: string; children: React.ReactNode }) {
    return (
        <section id={id} className={cn("overflow-hidden rounded-xl border bg-card", id && "scroll-mt-6")}>
            <header className="border-b px-5 py-4">
                <h2 className="font-medium">{title}</h2>
                <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
            </header>
            <div className="divide-y">{children}</div>
        </section>
    )
}

/** A setting with its control beside it, or below it when the control is wide. */
export function Setting({ label, description, htmlFor, wide, children }: {
    label: string
    description?: React.ReactNode
    htmlFor?: string
    wide?: boolean
    children: React.ReactNode
}) {
    return (
        <div className={cn("px-5 py-4", !wide && "flex flex-wrap items-center justify-between gap-x-6 gap-y-3")}>
            <div className="min-w-0 flex-1 basis-60">
                {htmlFor ? (
                    <Label htmlFor={htmlFor} className="text-sm font-medium">{label}</Label>
                ) : (
                    <p className="text-sm font-medium">{label}</p>
                )}
                {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
            </div>
            <div className={cn(wide ? "mt-3" : "shrink-0")}>{children}</div>
        </div>
    )
}
