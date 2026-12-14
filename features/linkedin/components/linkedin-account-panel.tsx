"use client"

import { useEffect, useEffectEvent, useRef, useState, type Ref } from "react"
import Image from "next/image"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { AlertTriangleIcon, ArrowUpRightIcon, Loader2Icon, LogOutIcon, PlusIcon, RefreshCwIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { describeCredential } from "@/features/credentials/credential-types"
import { useCredentialsByType } from "@/features/credentials/hooks/use-credentials"
import { cn } from "@/lib/utils"
import { disconnectLinkedIn, getLinkedInConnection, type LinkedInConnection } from "../actions"
import { LinkedInSetupSteps, SIGN_IN_LIMIT_NOTE } from "./linkedin-setup"

export type LinkedInAccountChoice = { id: string; name: string }
type Profile = LinkedInConnection["accounts"][number]

const NEW_APP_URL = "/credentials/new?type=LINKEDIN_APP&from=step"
const SOURCE = "clock-work-linkedin"

const date = (value: string) => new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })

/** How long the chosen sign-in still works: LinkedIn ends it after 60 days, and only the person can renew it. */
function SignInLine({ profile }: { profile: Profile }) {
    const ending = profile.daysLeft <= 7
    const text = !profile.daysLeft ? `This sign-in ended on ${date(profile.expiresAt)}. Press Reconnect.`
        : ending ? `This sign-in ends in ${profile.daysLeft} day${profile.daysLeft === 1 ? "" : "s"}. Press Reconnect for another 60.`
            : `Signed in until ${date(profile.expiresAt)}. LinkedIn asks you to sign in again every 60 days.`
    return (
        <p className={cn("mt-2 flex items-start gap-1.5 text-xs", !profile.daysLeft ? "font-medium text-destructive" : ending ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>
            {ending && <AlertTriangleIcon className="mt-px size-3.5 shrink-0" />}{text}
        </p>
    )
}

/**
 * Pick the LinkedIn app (the user's own, saved under Credentials), sign in to LinkedIn through
 * it in a popup, then pick the profile a node posts to.
 */
export function LinkedInAccountPanel({ credentialId, onCredentialChange, value, onChange, invalid, ref }: {
    credentialId: string
    onCredentialChange: (credentialId: string) => void
    value?: string
    onChange: (account: LinkedInAccountChoice | null) => void
    /** After a save attempt with no app or profile chosen: says what is still needed. */
    invalid?: boolean
    /** Focused when the step cannot be saved, which scrolls the panel's header into view. */
    ref?: Ref<HTMLElement>
}) {
    const apps = useCredentialsByType("LINKEDIN_APP")
    const appList = apps.data ?? []
    const app = appList.find((item) => item.id === credentialId)
    // Judged on fresh data only: the list is fetched again each time the panel opens.
    const appGone = Boolean(credentialId) && apps.isSuccess && !apps.isFetching && !app

    const query = useQuery({
        queryKey: ["linkedin-connection", credentialId],
        queryFn: () => getLinkedInConnection(credentialId),
        enabled: Boolean(app),
        // Always refetch on open: the profile may have been disconnected elsewhere since.
        staleTime: 0,
    })
    const connection = app ? query.data ?? null : null
    const accounts = connection?.accounts ?? []
    const selected = accounts.find((account) => account.memberId === value)
    const connected = accounts.length > 0

    const [connecting, setConnecting] = useState(false)
    const [confirming, setConfirming] = useState(false)
    const [appDeleted, setAppDeleted] = useState(false)
    const watcher = useRef<number | undefined>(undefined)
    const showAppDeleted = appDeleted && !credentialId

    // One LinkedIn app saved: use it.
    const chooseOnlyApp = useEffectEvent((list: { id: string }[]) => {
        if (!credentialId && list.length === 1) onCredentialChange(list[0].id)
    })
    useEffect(() => {
        if (apps.data) chooseOnlyApp(apps.data)
    }, [apps.data])

    // The app saved in this step was deleted from Credentials: forget it and its profile, so the
    // step cannot be saved with them. The warning stays until another app is chosen.
    if (appGone && !appDeleted) setAppDeleted(true)
    const forgetDeletedApp = useEffectEvent(() => {
        onCredentialChange("")
        onChange(null)
    })
    useEffect(() => {
        if (appGone) forgetDeletedApp()
    }, [appGone])

    // One profile to choose from: choose it.
    const chooseOnlyProfile = useEffectEvent((list: Profile[]) => {
        if (!value && list.length === 1) onChange({ id: list[0].memberId, name: list[0].name })
    })
    useEffect(() => {
        if (query.data) chooseOnlyProfile(query.data.accounts)
    }, [query.data])

    useEffect(() => {
        if (query.isError) toast.error("Could not check the LinkedIn connection.")
    }, [query.isError])

    const finished = useEffectEvent((data: { ok: boolean; name?: string; error?: string }) => {
        setConnecting(false)
        window.clearInterval(watcher.current)
        if (data.ok) toast.success("LinkedIn connected", { description: `Signed in as ${data.name}.` })
        else toast.error("LinkedIn was not connected", { description: data.error })
        void query.refetch()
    })

    useEffect(() => {
        const onMessage = (event: MessageEvent) => {
            if (event.origin !== window.location.origin || event.data?.source !== SOURCE) return
            finished(event.data)
        }
        window.addEventListener("message", onMessage)
        return () => {
            window.removeEventListener("message", onMessage)
            window.clearInterval(watcher.current)
        }
    }, [])

    const connect = () => {
        const returnTo = window.location.pathname + window.location.search
        const url = `/api/linkedin/connect?credentialId=${encodeURIComponent(credentialId)}&returnTo=${encodeURIComponent(returnTo)}`
        const width = 600
        const height = 760
        const left = Math.round(window.screenX + (window.outerWidth - width) / 2)
        const top = Math.round(window.screenY + (window.outerHeight - height) / 2)
        const popup = window.open(url, SOURCE, `popup,width=${width},height=${height},left=${left},top=${top}`)
        // Popups blocked: do the same flow in this tab; it comes back here afterwards.
        if (!popup) {
            window.location.href = url
            return
        }
        setConnecting(true)
        window.clearInterval(watcher.current)
        watcher.current = window.setInterval(() => {
            if (!popup.closed) return
            window.clearInterval(watcher.current)
            setConnecting(false)
            void query.refetch()
        }, 700)
    }

    const disconnect = async () => {
        try {
            await disconnectLinkedIn(credentialId)
            onChange(null)
            toast.success("LinkedIn disconnected", { description: `Clock Work no longer has access through ${app?.name ?? "this app"}.` })
        } catch {
            toast.error("Could not disconnect LinkedIn.")
        }
        setConfirming(false)
        void query.refetch()
    }

    const chooseApp = (id: string) => {
        if (!id || id === credentialId) return
        onCredentialChange(id)
        // Each app has its own connected profiles.
        onChange(null)
        setConfirming(false)
    }

    const status = apps.isLoading ? "Checking your LinkedIn apps…"
        : apps.isError && !apps.data ? "Could not load your LinkedIn apps"
            : !appList.length ? "Add your LinkedIn app to connect"
                : showAppDeleted ? "The LinkedIn app saved here was deleted"
                    : !credentialId ? "Choose your LinkedIn app"
                        : !app ? "Checking your LinkedIn apps…"
                            : !connection ? "Checking your LinkedIn connection…"
                                : selected ? `Posting as ${selected.name}`
                                    : connected ? "Choose a profile"
                                        : "Not connected yet"
    const needed = !appList.length ? "Add your LinkedIn app first"
        : !app ? "Choose your LinkedIn app"
            : connected ? "Choose a profile"
                : "Connect LinkedIn first"

    return (
        <section className={cn("shrink-0 overflow-hidden rounded-xl border bg-card", invalid && "border-destructive")}>
            {/* The focus target: focusing the header brings the message under it into view. */}
            <header ref={ref} tabIndex={-1} className="flex scroll-mt-4 items-center gap-3 px-4 py-3 outline-none">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-background">
                    <Image src="/logos/linkedin.svg" alt="" width={20} height={20} className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">LinkedIn profile</p>
                    {invalid
                        ? <p role="alert" className="text-xs font-medium text-destructive">{needed}</p>
                        : <p className="truncate text-xs text-muted-foreground">{status}</p>}
                </div>
                {connected ? (
                    <div className="flex shrink-0 gap-1">
                        <Button type="button" variant="ghost" size="sm" onClick={connect} disabled={connecting} title="Sign in again for another 60 days">
                            {connecting ? <Loader2Icon className="size-3.5 animate-spin" /> : <RefreshCwIcon className="size-3.5" />}Reconnect
                        </Button>
                        <Button type="button" variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive" onClick={() => setConfirming(true)} title="Disconnect LinkedIn" aria-label="Disconnect LinkedIn">
                            <LogOutIcon className="size-3.5" />
                        </Button>
                    </div>
                ) : connection && (
                    <Button type="button" size="sm" onClick={connect} disabled={connecting} className="shrink-0">
                        {connecting ? <><Loader2Icon className="size-3.5 animate-spin" />Waiting for LinkedIn…</> : "Connect LinkedIn"}
                    </Button>
                )}
            </header>

            {appList.length > 0 && (
                <div className="flex items-center gap-2 border-t px-4 py-2.5">
                    <span className="w-20 shrink-0 text-xs font-medium text-muted-foreground">LinkedIn app</span>
                    <Select value={app ? credentialId : ""} onValueChange={chooseApp}>
                        <SelectTrigger size="sm" className="min-w-0 flex-1" aria-label="LinkedIn app" aria-invalid={showAppDeleted || (invalid && !app) || undefined}>
                            <SelectValue placeholder="Choose your LinkedIn app" />
                        </SelectTrigger>
                        <SelectContent>
                            {appList.map((item) => (
                                <SelectItem key={item.id} value={item.id}>
                                    <span className="font-medium">{item.name}</span>
                                    <span className="text-xs text-muted-foreground">{describeCredential("LINKEDIN_APP", item.details)}</span>
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <Button type="button" variant="ghost" size="sm" className="shrink-0 text-muted-foreground" asChild>
                        <Link href={NEW_APP_URL} target="_blank" title="Add another LinkedIn app in a new tab"><PlusIcon className="size-3.5" />Add</Link>
                    </Button>
                </div>
            )}

            {showAppDeleted && (
                <p className="flex items-center gap-1.5 border-t bg-amber-500/5 px-4 py-2.5 text-xs text-amber-700 dark:text-amber-400">
                    <AlertTriangleIcon className="size-3.5 shrink-0" />The LinkedIn app this step used was deleted from Credentials. Choose another, then connect again.
                </p>
            )}

            {confirming && (
                <div className="flex flex-wrap items-center gap-2 border-t bg-destructive/5 px-4 py-2.5 text-sm">
                    <span className="flex-1 text-destructive">Disconnect LinkedIn from {app?.name ?? "this app"}? Steps that post with it will fail until you connect again.</span>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(false)}>Cancel</Button>
                    <Button type="button" variant="destructive" size="sm" onClick={disconnect}>Disconnect</Button>
                </div>
            )}

            {apps.isSuccess && !appList.length && <SetupGuide />}

            {connection && !connected && (
                <p className="border-t px-4 py-3 text-sm text-muted-foreground">Connect LinkedIn and sign in to the profile Clock Work may post to.</p>
            )}

            {connected && (
                <div className="border-t px-4 py-3">
                    <Select value={selected ? value : ""} onValueChange={(id) => {
                        const account = accounts.find((item) => item.memberId === id)
                        if (account) onChange({ id: account.memberId, name: account.name })
                    }}>
                        <SelectTrigger className="w-full" aria-label="Choose a profile">
                            <SelectValue placeholder="Choose a profile" />
                        </SelectTrigger>
                        <SelectContent>
                            {accounts.map((account) => (
                                <SelectItem key={account.memberId} value={account.memberId}>
                                    <span className="font-medium">{account.name}</span>
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    {selected && <SignInLine profile={selected} />}
                    {value && !selected && (
                        <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                            <AlertTriangleIcon className="size-3.5" />The profile saved in this step is no longer connected. Choose another or reconnect.
                        </p>
                    )}
                </div>
            )}
        </section>
    )
}

/** Shown until the user has saved a LinkedIn app under Credentials. Everything here is free. */
function SetupGuide() {
    return (
        <div className="space-y-3 border-t bg-muted/30 px-4 py-3 text-sm">
            <p className="text-muted-foreground">
                Posting to your own profile is free. Clock Work signs in through your own LinkedIn app, so only you control it. One-time setup:
            </p>
            <LinkedInSetupSteps
                last={
                    <>
                        Save the app&apos;s Client ID and Primary Client Secret in Clock Work. This step picks it up when you come back.
                        <Button type="button" size="sm" className="mt-2 flex w-fit" asChild>
                            <Link href={NEW_APP_URL} target="_blank">Add your LinkedIn app<ArrowUpRightIcon className="size-3.5" /></Link>
                        </Button>
                    </>
                }
            />
            <p className="text-xs text-muted-foreground">{SIGN_IN_LIMIT_NOTE}</p>
        </div>
    )
}
