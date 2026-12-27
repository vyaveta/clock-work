"use client"

import { useEffect, useState, type FormEvent, type ReactNode } from "react"
import Link from "next/link"
import { GlobeIcon, LaptopIcon } from "lucide-react"
import { ErrorState } from "@/components/error/error-state"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import {
  useComputers,
  useLatestProgram,
} from "@/features/computers/hooks/use-computers"
import type { LiveState } from "../client/connection"

/** Before the browser is open, and when it could not be opened or was closed. */
export function StartScreen({
  state: { phase, ended },
  onOpen,
}: {
  state: LiveState
  onOpen: (to?: string) => void
}) {
  // Quick only while none is on, to show at once that one was started in the other window.
  const [found, setFound] = useState(false)
  const computers = useComputers({ everyMs: found ? 30_000 : 5_000 })
  const isOn = !!computers.data?.computers.some(({ on }) => on)
  if (isOn !== found) setFound(isOn)
  const permission = useLocalPermission()

  if (computers.isPending)
    return (
      <Screen>
        <Spinner aria-label="Looking for your computer" />
      </Screen>
    )
  if (computers.isError)
    return (
      <Screen>
        <ErrorState
          error={computers.error}
          title="Your computers couldn't load"
          onRetry={() => void computers.refetch()}
        />
      </Screen>
    )
  const connected = computers.data.computers
  if (!connected.length)
    return (
      <Message
        icon={<LaptopIcon />}
        title="Connect your computer first"
        action={<SettingsLink>Connect my computer</SettingsLink>}
      >
        This browser runs on your own computer, in the same small program that
        searches job boards for you. You connect it once, and it is free.
      </Message>
    )
  if (!isOn)
    return (
      <Message
        icon={<LaptopIcon />}
        title="Your computer is off"
        action={<SettingsLink>How to start it</SettingsLink>}
      >
        Start the Clock Work program on this computer. This page notices by
        itself.
      </Message>
    )

  if (phase === "opening")
    return (
      <Message icon={<Spinner />} title="Opening the browser…">
        {permission === "prompt"
          ? "If your browser asks whether Clock Work may connect to apps on this device, choose Allow."
          : "It starts on your computer. This takes a few seconds."}
      </Message>
    )
  if (ended?.why === "missing")
    return (
      <NotFound
        names={connected.filter(({ on }) => on).map(({ name }) => name)}
        versions={connected.filter(({ on }) => on).map((one) => one.version)}
        denied={permission === "denied"}
        onRetry={() => onOpen()}
      />
    )
  if (ended && ended.why !== "stopped") {
    const { title, text } = {
      refused: { title: "The browser didn't open", text: ended.text },
      replaced: {
        title: "Open in another tab",
        text: "This browser can only be seen in one place at a time.",
      },
      lost: {
        title: "The connection was lost",
        text: "The Clock Work program on this computer was closed, or stopped answering.",
      },
      other: { title: "The browser is closed", text: ended.text },
    }[ended.why]
    return (
      <Message
        icon={<GlobeIcon />}
        title={title}
        action={
          <Button onClick={() => onOpen()}>
            {ended.why === "replaced" ? "Show it here" : "Open it again"}
          </Button>
        }
      >
        {text}
      </Message>
    )
  }
  return <Start asks={permission === "prompt"} onOpen={onOpen} />
}

function Screen({ children }: { children: ReactNode }) {
  return (
    <div className="flex size-full items-center justify-center overflow-y-auto p-6">
      {children}
    </div>
  )
}

function Message({
  icon,
  title,
  action,
  children,
}: {
  icon: ReactNode
  title: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <Screen>
      <Empty>
        <EmptyHeader className="max-w-md">
          <EmptyMedia variant="icon">{icon}</EmptyMedia>
          <EmptyTitle>{title}</EmptyTitle>
          <EmptyDescription role="status">{children}</EmptyDescription>
        </EmptyHeader>
        {action && <EmptyContent>{action}</EmptyContent>}
      </Empty>
    </Screen>
  )
}

const SettingsLink = ({ children }: { children: ReactNode }) => (
  <Button asChild>
    <Link href="/settings#computers">{children}</Link>
  </Button>
)

function Start({
  asks,
  onOpen,
}: {
  /** The person's browser is going to ask for permission. */
  asks: boolean
  onOpen: (to?: string) => void
}) {
  const [to, setTo] = useState("")
  const submit = (event: FormEvent) => {
    event.preventDefault()
    onOpen(to.trim().slice(0, 4_000) || undefined)
  }
  return (
    <Screen>
      <Empty>
        <EmptyHeader className="max-w-md">
          <EmptyMedia variant="icon">
            <GlobeIcon />
          </EmptyMedia>
          <EmptyTitle>Where do you want to go?</EmptyTitle>
          <EmptyDescription>
            A separate browser on your own computer, shown here. It has none of
            your sign-ins, and forgets everything when you stop it. Pika can use
            it for you: try “open decathlon.in”.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="max-w-md">
          <form onSubmit={submit} className="flex w-full gap-2">
            <Input
              autoFocus
              value={to}
              onChange={(event) => setTo(event.target.value)}
              aria-label="Address or search"
              placeholder="Web address or search"
              autoCapitalize="off"
              autoComplete="off"
              spellCheck={false}
            />
            <Button type="submit">Open</Button>
          </form>
          {asks && (
            <p className="text-xs text-muted-foreground">
              Your browser will ask once whether Clock Work may connect to apps
              on this device. Choose Allow: that is how the picture gets here,
              without leaving your computer.
            </p>
          )}
        </EmptyContent>
      </Empty>
    </Screen>
  )
}

/** The program didn't answer on this computer, although one of the person's computers is on. */
function NotFound({
  names,
  versions,
  denied,
  onRetry,
}: {
  names: string[]
  versions: string[]
  denied: boolean
  onRetry: () => void
}) {
  const latest = useLatestProgram()
  const outdated =
    !!latest.data &&
    versions.every(
      (version) => version !== "source" && version !== latest.data?.version
    )
  const again = (
    <Button variant="outline" onClick={onRetry}>
      Try again
    </Button>
  )
  if (denied)
    return (
      <Message
        icon={<GlobeIcon />}
        title="Your browser doesn't allow it"
        action={again}
      >
        Press the icon to the left of this page&apos;s address, allow access to
        apps on this device, and try again.
      </Message>
    )
  if (outdated)
    return (
      <Message
        icon={<LaptopIcon />}
        title="Update the program on your computer"
        action={
          <div className="flex gap-2">
            <SettingsLink>Show the command</SettingsLink>
            {again}
          </div>
        }
      >
        The one that is running is from before this browser was added.
      </Message>
    )
  return (
    <Message
      icon={<LaptopIcon />}
      title="Can't reach the program on this computer"
      action={again}
    >
      It is running on{" "}
      <span data-pika="private">{names.join(" and ") || "your computer"}</span>
      {
        ". Open this page there: the browser only shows on the computer it runs on. If that is this one, use Chrome or Edge, and allow access to apps on this device when it asks."
      }
    </Message>
  )
}

/**
 * Whether the person's browser lets this site talk to a program on the same computer. Null where it doesn't say, or
 * doesn't ask, as for a copy of the app that runs on this computer itself.
 */
function useLocalPermission() {
  const [permission, setPermission] = useState<PermissionState | null>(null)
  useEffect(() => {
    if (/^(?:localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname))
      return
    let status: PermissionStatus | undefined
    let over = false
    const read = () => setPermission(status?.state ?? null)
    const ask = async () => {
      // The newer name first. Not in TypeScript's list yet.
      for (const name of ["loopback-network", "local-network-access"]) {
        try {
          status = await navigator.permissions.query({
            name: name as PermissionName,
          })
          break
        } catch {}
      }
      if (over || !status) return
      read()
      status.addEventListener("change", read)
    }
    void ask()
    return () => {
      over = true
      status?.removeEventListener("change", read)
    }
  }, [])
  return permission
}
