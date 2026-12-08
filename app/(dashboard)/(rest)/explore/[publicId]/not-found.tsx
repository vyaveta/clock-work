import Link from "next/link"
import { CompassIcon } from "lucide-react"
import { Button } from "@/components/ui/button"

export default function PublicWorkflowNotFound() {
    return (
        <div className="mx-auto flex w-full max-w-7xl flex-col items-center px-4 py-20 text-center">
            <CompassIcon className="size-8 text-muted-foreground/60" />
            <h1 className="mt-3 text-lg font-semibold">This workflow isn&apos;t public</h1>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">Its owner made it private or deleted it, or the link is wrong.</p>
            <Button variant="outline" size="sm" className="mt-4" asChild>
                <Link href="/explore">Browse Explore</Link>
            </Button>
        </div>
    )
}
