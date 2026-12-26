"use client"

import { useMutation } from "@tanstack/react-query"
import { DatabaseIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import type { Connected } from "../server/connected"

/** The databases someone has connected, to pick the one in which something of theirs is kept. */
export function PickDatabase({
  databases,
  use,
  onUsed,
}: {
  databases: Connected[]
  use: (id: string) => Promise<unknown>
  onUsed: () => unknown
}) {
  const pick = useMutation({
    mutationFn: use,
    onSuccess: onUsed,
    onError: (error) =>
      toast.error("That database couldn't be used", {
        description: error.message,
      }),
  })
  return (
    <ul className="divide-y rounded-lg border">
      {databases.map(({ id, name, address }) => (
        <li key={id} className="flex items-center gap-3 px-3 py-2">
          <DatabaseIcon
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground"
          />
          <div className="min-w-0 flex-1 text-sm">
            <p className="truncate font-medium">{name}</p>
            <p className="truncate text-xs text-muted-foreground">{address}</p>
          </div>
          <Button
            size="sm"
            variant="outline"
            aria-label={`Use this one: ${name}`}
            disabled={pick.isPending}
            onClick={() => pick.mutate(id)}
          >
            {pick.isPending && pick.variables === id && <Spinner />}
            Use this one
          </Button>
        </li>
      ))}
    </ul>
  )
}
