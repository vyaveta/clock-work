"use client"

import { useId, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { KeyRoundIcon, PlusIcon, TriangleAlertIcon } from "lucide-react"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { useTRPC } from "@/trpc/client"
import type { ApiKey } from "../api/keys"
import { CopyButton } from "./copy-button"

const dayOf = (at: string) =>
  new Date(at).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  })
const momentOf = (at: string) =>
  new Date(at).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  })

const LASTS: [string, string, number | null][] = [
  ["never", "Until I revoke it", null],
  ["90", "90 days", 90],
  ["365", "1 year", 365],
]

/** The keys that were made, and making and revoking them. */
export function ApiKeys() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const keys = useQuery(trpc.money.keys.list.queryOptions())
  const [making, setMaking] = useState(false)
  const [ending, setEnding] = useState<ApiKey | null>(null)
  const refresh = () =>
    queryClient.invalidateQueries(trpc.money.keys.list.pathFilter())
  const revoke = useMutation(
    trpc.money.keys.revoke.mutationOptions({
      onSuccess: () => {
        toast.success("The key stopped working")
        void refresh()
      },
      onError: (error) =>
        toast.error("The key was not revoked", { description: error.message }),
    })
  )
  return (
    <section aria-labelledby="keys" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="keys" className="text-lg font-semibold">
            Keys
          </h2>
          <p className="text-sm text-muted-foreground">
            One for each app, so that you can stop one without the others.
          </p>
        </div>
        <Button onClick={() => setMaking(true)}>
          <PlusIcon />
          New key
        </Button>
      </div>
      {keys.isLoading ? (
        <Skeleton className="h-20 rounded-xl" />
      ) : keys.error ? (
        <p role="alert" className="text-sm text-destructive">
          {keys.error.message}
        </p>
      ) : keys.data?.length ? (
        <ul className="divide-y rounded-xl border bg-card">
          {keys.data.map((key) => {
            const isOver =
              key.expiresAt !== null && new Date(key.expiresAt) < new Date()
            return (
              <li
                key={key.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4"
              >
                <div className="min-w-0 flex-1 basis-56">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    <span className="min-w-0 break-words">{key.name}</span>
                    <Badge variant="secondary">
                      {key.canWrite ? "Read and write" : "Read only"}
                    </Badge>
                    {isOver && <Badge variant="destructive">Ran out</Badge>}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    <code>{key.hint}…</code> · made {dayOf(key.createdAt)}
                    {key.expiresAt &&
                      ` · ${isOver ? "ran out" : "works until"} ${dayOf(key.expiresAt)}`}
                  </p>
                </div>
                <p className="text-xs text-muted-foreground">
                  {key.lastUsedAt
                    ? `${key.calls.toLocaleString()} ${key.calls === 1 ? "request" : "requests"}, last ${momentOf(key.lastUsedAt)}`
                    : "Not used yet"}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={revoke.isPending}
                  onClick={() => setEnding(key)}
                >
                  {isOver ? "Remove" : "Revoke"}
                </Button>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="flex items-center gap-3 rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
          <KeyRoundIcon aria-hidden className="size-5 shrink-0" />
          No app is connected yet. Make a key, and give it to whoever builds the
          other app together with the guide.
        </div>
      )}
      {making && (
        <NewKey
          onClose={() => setMaking(false)}
          onMade={() => void refresh()}
        />
      )}
      <AlertDialog
        open={ending !== null}
        onOpenChange={(open) => !open && setEnding(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke “{ending?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              The app that uses this key can&apos;t read or add payments any
              more, from this moment. What it added stays. This can&apos;t be
              undone, but you can make a new key.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => ending && revoke.mutate({ id: ending.id })}
            >
              Revoke the key
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}

function NewKey({
  onClose,
  onMade,
}: {
  onClose: () => void
  onMade: () => void
}) {
  const trpc = useTRPC()
  const id = useId()
  const [name, setName] = useState("")
  const [access, setAccess] = useState("write")
  const [lasts, setLasts] = useState("never")
  const create = useMutation(
    trpc.money.keys.create.mutationOptions({
      onSuccess: onMade,
      // The key is only ever in this window.
      gcTime: 0,
    })
  )
  const made = create.data
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="sm:max-w-md"
        // A key that is shown once must not be closed by a click beside it.
        onInteractOutside={(event) => made && event.preventDefault()}
      >
        {made ? (
          <>
            <DialogHeader>
              <DialogTitle>Copy the key now</DialogTitle>
              <DialogDescription>
                It is only shown this once. Clock Work keeps its fingerprint,
                not the key.
              </DialogDescription>
            </DialogHeader>
            <code className="block rounded-lg border bg-muted p-3 text-sm break-all select-all">
              {made.key}
            </code>
            <p className="flex items-start gap-2 text-sm text-muted-foreground">
              <TriangleAlertIcon
                aria-hidden
                className="mt-0.5 size-4 shrink-0"
              />
              Whoever has it can{" "}
              {made.info.canWrite ? "read, add and delete" : "read"} your
              payments. Send it in private, and not in the same message as the
              guide.
            </p>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                I have it
              </Button>
              <CopyButton
                text={made.key}
                label="the key"
                size="default"
                variant="default"
              >
                Copy the key
              </CopyButton>
            </DialogFooter>
          </>
        ) : (
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              const days = LASTS.find(([value]) => value === lasts)![2]
              create.mutate({ name, canWrite: access === "write", days })
            }}
          >
            <DialogHeader>
              <DialogTitle>New key</DialogTitle>
              <DialogDescription>
                It opens your own payments in Money, and nothing else of Clock
                Work.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Label htmlFor={`${id}-name`}>Which app is it for?</Label>
              <Input
                id={`${id}-name`}
                value={name}
                maxLength={60}
                required
                autoFocus
                placeholder="Navneet's money app"
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor={`${id}-access`}>It may</Label>
                <Select value={access} onValueChange={setAccess}>
                  <SelectTrigger id={`${id}-access`} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="write">Read and write</SelectItem>
                    <SelectItem value="read">Only read</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor={`${id}-lasts`}>It works</Label>
                <Select value={lasts} onValueChange={setLasts}>
                  <SelectTrigger id={`${id}-lasts`} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LASTS.map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {create.error && (
              <p role="alert" className="text-sm text-destructive">
                {create.error.message}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button disabled={create.isPending || !name.trim()}>
                {create.isPending && <Spinner />}
                Make the key
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
