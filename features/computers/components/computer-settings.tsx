"use client"

import { useState, type MouseEvent } from "react"
import { LaptopIcon, RadioIcon, UnplugIcon } from "lucide-react"
import { ErrorState } from "@/components/error/error-state"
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
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { RelativeTime } from "@/features/executions/components/history/client-bits"
import { Section, Setting } from "@/features/settings/components/section"
import { cn } from "@/lib/utils"
import { startCommand } from "../command"
import {
  inDevelopment,
  useCheckComputer,
  useComputers,
  useLatestProgram,
  useStartLink,
  useUnlinkComputer,
} from "../hooks/use-computers"
import { MAX_COMPUTERS } from "../protocol"
import { CommandBox, useOrigin } from "./command-box"
import { ConnectDialog } from "./connect-dialog"

type Computer = NonNullable<
  ReturnType<typeof useComputers>["data"]
>["computers"][number]

const SYSTEMS: Record<string, string> = {
  win32: "Windows",
  darwin: "macOS",
  linux: "Linux",
}

/** Settings, "Your computers": where someone's browser searches run, and connecting or disconnecting one. */
export function ComputerSettings() {
  const [connecting, setConnecting] = useState(false)
  const link = useStartLink()
  // Quick only while someone is connecting one, to show at once that it worked.
  const computers = useComputers({ everyMs: connecting ? 2_500 : 30_000 })
  const connected = computers.data?.computers.find(
    ({ id }) => id === link.data?.id
  )

  const connect = () => {
    link.mutate()
    setConnecting(true)
  }

  return (
    <Section
      id="computers"
      title="Your computers"
      description="Some job boards are searched with a real browser. It runs on your own computer, and only ever for your own searches."
    >
      {computers.isPending ? (
        <div
          className="px-5 py-4"
          aria-busy="true"
          aria-label="Loading your computers"
        >
          <Skeleton className="h-10 w-full" />
        </div>
      ) : computers.isError ? (
        <ErrorState
          compact
          error={computers.error}
          title="Your computers couldn't load"
          onRetry={() => void computers.refetch()}
          className="m-5 w-auto"
        />
      ) : (
        <>
          {computers.data.computers.map((computer) => (
            <ComputerRow key={computer.id} computer={computer} />
          ))}
          <ConnectRow
            count={computers.data.computers.length}
            ready={computers.data.ready}
            onConnect={connect}
          />
        </>
      )}
      <ConnectDialog
        open={connecting}
        onOpenChange={setConnecting}
        link={link.data}
        error={link.error?.message}
        connected={connected}
        onNewCode={() => link.mutate()}
      />
    </Section>
  )
}

function ConnectRow({
  count,
  ready,
  onConnect,
}: {
  count: number
  ready: boolean
  onConnect: () => void
}) {
  const full = count >= MAX_COMPUTERS
  return (
    <Setting
      label={count ? "Connect another computer" : "No computer is connected"}
      description={
        !ready
          ? "The app's database has to be updated for this first. Whoever runs this site does that with npx prisma migrate deploy."
          : full
            ? `You can connect up to ${MAX_COMPUTERS}. Disconnect one that you don't use any more.`
            : count
              ? "Whichever one is on does the search."
              : "Your job searches leave out Internshala and Shine until you connect one. It is free and takes about two minutes, plus a download of about 320 MB."
      }
    >
      <Button
        variant={count ? "outline" : "default"}
        disabled={!ready || full}
        onClick={onConnect}
      >
        <LaptopIcon />
        Connect my computer
      </Button>
    </Setting>
  )
}

function ComputerRow({ computer }: { computer: Computer }) {
  const { id, name, platform, on, seenAt } = computer
  const check = useCheckComputer(name)
  const [leaving, setLeaving] = useState(false)
  const latest = useLatestProgram()
  // One that is started from the project's folder is always current.
  const outdated =
    !!latest.data &&
    computer.version !== "source" &&
    computer.version !== latest.data.version

  return (
    <div className="space-y-3 px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-60">
          <p className="flex items-center gap-2 text-sm font-medium">
            <span data-pika="private" className="truncate">
              {name}
            </span>
            <Badge variant="outline">
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  on ? "bg-emerald-500" : "bg-muted-foreground/40"
                )}
              />
              {on ? "On" : "Off"}
            </Badge>
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {SYSTEMS[platform] ?? platform}
            {" · "}
            {on ? (
              "ready for your searches"
            ) : seenAt ? (
              <>
                last on <RelativeTime date={seenAt} />
              </>
            ) : (
              "not started yet"
            )}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={check.isPending}
            onClick={() => check.mutate({ id })}
          >
            {check.isPending ? <Spinner /> : <RadioIcon />}
            {check.isPending ? "Checking…" : "Check"}
          </Button>
          <Button variant="outline" onClick={() => setLeaving(true)}>
            <UnplugIcon />
            Disconnect
          </Button>
        </div>
      </div>
      {(!on || outdated) && (
        <StartAgain computer={computer} outdated={on && outdated} />
      )}
      <Disconnect
        computer={computer}
        open={leaving}
        onOpenChange={setLeaving}
      />
    </div>
  )
}

/** What to run on a computer that is off, or whose program is older than the app's. */
function StartAgain({
  computer,
  outdated,
}: {
  computer: Computer
  outdated: boolean
}) {
  const app = useOrigin()
  const latest = useLatestProgram()
  const [open, setOpen] = useState(false)
  // Quick only while someone is starting it, to show at once that it worked.
  useComputers({ everyMs: 2_500, enabled: open })
  const command = inDevelopment
    ? "npm run computer"
    : latest.data &&
      startCommand({
        app,
        version: latest.data.version,
        windows: computer.platform === "win32",
      })
  if (!command) return null
  return (
    <details
      className="text-sm"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="w-fit cursor-pointer text-primary underline-offset-4 hover:underline">
        {outdated ? "There is a newer version" : "Start it again"}
      </summary>
      <div className="mt-2 space-y-2">
        <p className="text-muted-foreground">
          {outdated
            ? "Close the program on that computer, then run this there."
            : `Run this on that computer${inDevelopment ? ", in this project's folder" : ""}, and leave the window open.`}
        </p>
        <CommandBox command={command} />
      </div>
    </details>
  )
}

function Disconnect({
  computer: { id, name },
  open,
  onOpenChange,
}: {
  computer: Computer
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const unlink = useUnlinkComputer(name)
  const confirm = (event: MouseEvent) => {
    // It stays open, showing progress, until the computer is disconnected.
    event.preventDefault()
    unlink.mutate({ id }, { onSuccess: () => onOpenChange(false) })
  }
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!unlink.isPending) onOpenChange(next)
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Disconnect {name}?</AlertDialogTitle>
          <AlertDialogDescription>
            It stops at once and gets no more of your searches. To use it again
            you connect it with a new code.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={unlink.isPending}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={confirm}
            disabled={unlink.isPending}
          >
            {unlink.isPending ? (
              <>
                <Spinner />
                Disconnecting…
              </>
            ) : (
              "Disconnect"
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
