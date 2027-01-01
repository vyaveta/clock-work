"use client"

import { useId, useState } from "react"
import Link from "next/link"
import { useQueryClient } from "@tanstack/react-query"
import { DatabaseIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { PickDatabase } from "@/features/databases/components/pick-database"
import { useTRPC } from "@/trpc/client"
import { changeDatabase, setCurrency } from "../client/api"
import { useMoney } from "../hooks/use-money"
import { COMMON_CURRENCIES } from "../options"
import { NEW_DATABASE } from "./get-ready"

const nameOf = (code: string) => {
  const name = new Intl.DisplayNames("en", { type: "currency" }).of(code)
  return name && name !== code ? `${code} · ${name}` : code
}

/** The currency, and which database the payments are in. */
export function SettingsDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { overview, currency, change } = useMoney()
  const id = useId()
  const [busy, setBusy] = useState(false)
  const { place, databases } = overview
  const here = place.kind === "ready" ? place.database : null
  const others = databases.filter((one) => one.id !== here?.id)
  const all = [
    ...new Set([...COMMON_CURRENCIES, ...Intl.supportedValuesOf("currency")]),
  ]
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Money settings</DialogTitle>
          <DialogDescription>
            They count for the page, the chat and other apps.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-currency`}>Currency</Label>
            <Select
              value={currency}
              disabled={busy}
              onValueChange={(next) => {
                setBusy(true)
                void change(() => setCurrency(next)).then(() => setBusy(false))
              }}
            >
              <SelectTrigger id={`${id}-currency`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper" className="max-h-72">
                {all.map((code) => (
                  <SelectItem key={code} value={code}>
                    {nameOf(code)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Only the sign changes. 500 stays 500: nothing is converted.
            </p>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Where it is kept</p>
            {here && (
              <p className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
                <DatabaseIcon
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground"
                />
                <span className="min-w-0 flex-1 truncate">
                  {here.name}
                  <span className="block truncate text-xs text-muted-foreground">
                    {here.address}
                  </span>
                </span>
              </p>
            )}
            {others.length > 0 && (
              <details className="text-sm">
                <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                  Use another database
                </summary>
                <p className="my-2 text-xs text-muted-foreground">
                  Payments stay in the database they are in. The other one
                  starts with its own, and you can come back.
                </p>
                <PickDatabase
                  databases={others}
                  use={changeDatabase}
                  onUsed={() =>
                    queryClient.invalidateQueries(
                      trpc.money.overview.pathFilter()
                    )
                  }
                />
              </details>
            )}
            <Button asChild size="sm" variant="outline">
              <Link href={NEW_DATABASE}>Connect another database</Link>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
