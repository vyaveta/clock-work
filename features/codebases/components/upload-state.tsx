"use client"

import { Button } from "@/components/ui/button"
import { Meter } from "@/features/learning/components/figures"
import type { Upload } from "../client/uploads"
import { useUploads } from "../hooks/use-uploads"

/** How far code is on its way into the person's database, or why it stopped. */
export function UploadState({ upload }: { upload: Upload }) {
  const { again, drop } = useUploads()
  const { id, name, phase, part, problem } = upload
  if (phase === "failed")
    return (
      <div className="space-y-2">
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
        <p className="text-sm text-muted-foreground">
          What has arrived is kept, so it goes on from there.
        </p>
        <div className="flex gap-2">
          <Button size="sm" onClick={() => void again(id)}>
            Try again
          </Button>
          <Button size="sm" variant="ghost" onClick={() => drop(id)}>
            Not now
          </Button>
        </div>
      </div>
    )
  const doing =
    phase === "mapping"
      ? "Making the map"
      : `Keeping it in your database · ${Math.round(part * 100)}%`
  return (
    <div className="space-y-1.5">
      <p role="status" className="text-sm text-muted-foreground">
        {doing}
      </p>
      <Meter value={part * 100} label={`${doing}: ${name}`} className="h-1.5" />
    </div>
  )
}
