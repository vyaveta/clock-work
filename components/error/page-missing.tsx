import Link from "next/link"
import { FileQuestionIcon } from "lucide-react"
import { Button } from "@/components/ui/button"

/** For an address that leads nowhere, and for a page someone can't open. It says the same for both. */
export function PageMissing() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-6 py-16 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <FileQuestionIcon aria-hidden className="size-6" />
      </span>
      <h1 className="mt-4 text-lg font-semibold">
        This page isn&apos;t available
      </h1>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">
        It may have moved, or been turned off. If you need it, ask whoever runs
        this app.
      </p>
      <Button asChild className="mt-5">
        {/* Leads to the first page they can open. */}
        <Link href="/" prefetch={false}>
          Go to my start page
        </Link>
      </Button>
    </div>
  )
}
