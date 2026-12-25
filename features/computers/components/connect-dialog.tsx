"use client"

import { useState } from "react"
import { CircleCheckIcon, RotateCwIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useNow } from "@/features/executions/components/history/client-bits"
import { connectCommand } from "../command"
import { inDevelopment, useLatestProgram } from "../hooks/use-computers"
import { CommandBox, useIsWindows, useOrigin } from "./command-box"

type Link = { id: string; code: string; expiresAt: Date }

/** How to connect a computer, and what comes of it while the person does it. */
export function ConnectDialog({
  open,
  onOpenChange,
  link,
  error,
  connected,
  onNewCode,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The code that was just made. Undefined while it is being made. */
  link: Link | undefined
  /** Why there is no code. */
  error: string | undefined
  /** The computer that used the code. `on`: its browser is ready too. */
  connected: { name: string; on: boolean } | undefined
  onNewCode: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Connect my computer</DialogTitle>
          <DialogDescription>
            It then searches the job boards that need a real browser, for you
            and nobody else.
          </DialogDescription>
        </DialogHeader>
        {connected ? (
          <Connected {...connected} />
        ) : error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : link ? (
          <Steps key={link.id} link={link} onNewCode={onNewCode} />
        ) : (
          <p className="flex items-center gap-2 py-6 text-muted-foreground">
            <Spinner />
            Making a code…
          </p>
        )}
        <DialogFooter className="items-center">
          {link && !connected && (
            <p
              role="status"
              className="flex flex-1 items-center gap-2 text-sm text-muted-foreground"
            >
              <Spinner aria-hidden />
              Waiting for your computer…
            </p>
          )}
          <Button
            variant={connected ? "default" : "outline"}
            onClick={() => onOpenChange(false)}
          >
            {connected ? "Done" : "Cancel"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Connected({ name, on }: { name: string; on: boolean }) {
  return (
    <div role="status" className="flex gap-3 py-2">
      {on ? (
        <CircleCheckIcon className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
      ) : (
        <Spinner aria-hidden className="mt-0.5 size-5 shrink-0" />
      )}
      <div className="space-y-1">
        <p className="font-medium">
          {on ? `${name} is ready` : `${name} is connected`}
        </p>
        <p className="text-muted-foreground">
          {on
            ? "Leave its window open while you want it to search. Close the window whenever you want your computer to yourself."
            : "It is getting its browser ready now. The first time that is a download of about 320 MB, so it can take a few minutes. You can close this."}
        </p>
      </div>
    </div>
  )
}

function Steps({ link, onNewCode }: { link: Link; onNewCode: () => void }) {
  const isWindows = useIsWindows()
  const [chosen, setChosen] = useState<"windows" | "other">()
  const windows = chosen ? chosen === "windows" : isWindows
  const app = useOrigin()
  const latest = useLatestProgram()
  const now = useNow(5_000)
  const tooOld = now !== null && now > link.expiresAt.getTime()

  const command = inDevelopment
    ? `npm run computer connect ${link.code}`
    : latest.data &&
      connectCommand({ app, version: latest.data.version, windows }, link.code)

  return (
    <div className="space-y-4">
      <ToggleGroup
        type="single"
        variant="outline"
        spacing={0}
        value={windows ? "windows" : "other"}
        onValueChange={(next) => {
          if (next) setChosen(next as "windows" | "other")
        }}
        aria-label="The computer you connect"
      >
        <ToggleGroupItem value="windows" className="px-3">
          Windows
        </ToggleGroupItem>
        <ToggleGroupItem value="other" className="px-3">
          Mac or Linux
        </ToggleGroupItem>
      </ToggleGroup>

      <ol className="list-decimal space-y-3 pl-5 marker:text-muted-foreground">
        <li>
          Get{" "}
          <a
            href="https://nodejs.org/en/download"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Node.js
          </a>{" "}
          if that computer doesn&apos;t have it. It is free. Version 22 or newer
          works.
        </li>
        <li>
          {windows ? (
            <>
              Press the Windows key, type <strong>PowerShell</strong> and press
              Enter.
            </>
          ) : (
            <>
              Open the <strong>Terminal</strong> app.
            </>
          )}
          {inDevelopment && " Go to the folder of this project."}
        </li>
        <li className="space-y-2">
          <p>Paste this there and press Enter.</p>
          {tooOld ? (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed px-3 py-2">
              <span className="text-muted-foreground">
                The code in it was only good for 15 minutes.
              </span>
              <Button size="sm" variant="outline" onClick={onNewCode}>
                <RotateCwIcon />
                Make a new one
              </Button>
            </div>
          ) : command ? (
            <CommandBox command={command} />
          ) : latest.isPending ? (
            <p className="flex items-center gap-2 text-muted-foreground">
              <Spinner />
              One moment…
            </p>
          ) : (
            <p className="text-destructive">
              {latest.isError
                ? "The program couldn't be found. Check your internet connection and open this again."
                : "This site was put online without the program. Whoever runs it has to build it with npm run build."}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            It works once, for 15 minutes. Only use a command you copied here
            yourself: with a code from someone else, your computer would work
            for them.
          </p>
        </li>
        <li>
          Leave that window open. When you close it, your computer stops
          searching.
        </li>
      </ol>
    </div>
  )
}
