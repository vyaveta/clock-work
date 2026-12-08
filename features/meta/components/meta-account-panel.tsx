"use client"

import { useEffect, useEffectEvent, useRef, useState, type Ref } from "react"
import Image from "next/image"
import Link from "next/link"
import { AlertTriangleIcon, ArrowUpRightIcon, Loader2Icon, LogOutIcon, PlusIcon, RefreshCwIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { describeCredential } from "@/features/credentials/credential-types"
import { cn } from "@/lib/utils"
import { useCredentialsByType } from "@/features/credentials/hooks/use-credentials"
import { disconnectMeta, getMetaConnection, type MetaConnection } from "../actions"
import { DEVELOPMENT_MODE_NOTE, MetaSetupSteps } from "./meta-setup"

export type MetaAccount = { id: string; name: string }
type Kind = "facebook" | "instagram"

const NEW_APP_URL = "/credentials/new?type=META_APP&from=step"

const COPY: Record<Kind, { title: string; logo: string; empty: string; pick: string; needed: string }> = {
    facebook: {
        title: "Facebook Page",
        logo: "/logos/facebook.svg",
        empty: "Connect Facebook and choose the Pages Clock Work may post to. Personal profiles cannot be posted to through Meta's API.",
        pick: "Choose a Page",
        needed: "Connect Facebook and choose a Page",
    },
    instagram: {
        title: "Instagram account",
        logo: "/logos/instagram.svg",
        empty: "Instagram posts go through the Facebook Page your Instagram professional account is linked to. Connect Facebook and tick that Page.",
        pick: "Choose an Instagram account",
        needed: "Connect Facebook and choose an Instagram account",
    },
}

function accountsFor(kind: Kind, connection: MetaConnection | null) {
    const pages = connection?.pages ?? []
    return kind === "facebook"
        ? pages.map((page) => ({ id: page.pageId, name: page.name, detail: page.instagramUsername ? `Instagram @${page.instagramUsername} linked` : "Facebook Page" }))
        : pages.filter((page) => page.instagramId).map((page) => ({ id: page.instagramId!, name: `@${page.instagramUsername ?? page.instagramId}`, detail: `Through the ${page.name} Page` }))
}

/**
 * Pick the Meta app (the user's own, saved under Credentials), connect Facebook through it
 * in a popup, then pick the Page or Instagram account a node posts to.
 */
export function MetaAccountPanel({ kind, credentialId, onCredentialChange, value, onChange, onConnection, invalid, ref }: {
    kind: Kind
    /** The Meta app credential the Pages are connected through. */
    credentialId: string
    onCredentialChange: (credentialId: string) => void
    value?: string
    onChange: (account: MetaAccount | null) => void
    /** Lets the dialog react to the connection, e.g. whether uploads can reach Instagram. */
    onConnection?: (connection: MetaConnection) => void
    /** After a save attempt with no app or account chosen: says what is still needed. */
    invalid?: boolean
    /** Focused when the step cannot be saved, which scrolls the panel's header into view. */
    ref?: Ref<HTMLElement>
}) {
    const apps = useCredentialsByType("META_APP")
    const appList = apps.data ?? []
    const app = appList.find((item) => item.id === credentialId)
    // Judged on fresh data only: the list is fetched again each time the panel opens.
    const appGone = Boolean(credentialId) && apps.isSuccess && !apps.isFetching && !app

    // The connection for each app is loaded on its own; a stale one is never shown for another app.
    const [loadedFor, setLoadedFor] = useState<{ credentialId: string; connection: MetaConnection } | null>(null)
    const [version, setVersion] = useState(0)
    const [connecting, setConnecting] = useState(false)
    const [confirming, setConfirming] = useState(false)
    const [appDeleted, setAppDeleted] = useState(false)
    const watcher = useRef<number | undefined>(undefined)
    const copy = COPY[kind]
    const connection = app && loadedFor?.credentialId === credentialId ? loadedFor.connection : null
    const accounts = accountsFor(kind, connection)
    const selected = accounts.find((account) => account.id === value)
    const connected = (connection?.pages.length ?? 0) > 0
    const showAppDeleted = appDeleted && !credentialId

    // One Meta app saved: use it.
    const chooseOnlyApp = useEffectEvent((list: { id: string }[]) => {
        if (!credentialId && list.length === 1) onCredentialChange(list[0].id)
    })
    useEffect(() => {
        if (apps.data) chooseOnlyApp(apps.data)
    }, [apps.data])

    // The app saved in this step was deleted from Credentials: forget it and its Page, so the
    // step cannot be saved with them. The user chooses another app themselves; the warning
    // stays until they do, so it is remembered here.
    if (appGone && !appDeleted) setAppDeleted(true)
    const forgetDeletedApp = useEffectEvent(() => {
        onCredentialChange("")
        onChange(null)
    })
    useEffect(() => {
        if (appGone) forgetDeletedApp()
    }, [appGone])

    const loaded = useEffectEvent((id: string, next: MetaConnection) => {
        setLoadedFor({ credentialId: id, connection: next })
        onConnection?.(next)
        const options = accountsFor(kind, next)
        // One account to choose from: choose it.
        if (!value && options.length === 1) onChange({ id: options[0].id, name: options[0].name })
    })

    const appReady = Boolean(app)
    useEffect(() => {
        if (!credentialId || !appReady) return
        let live = true
        getMetaConnection(credentialId)
            .then((next) => live && loaded(credentialId, next))
            .catch(() => live && toast.error("Could not check the Facebook connection."))
        return () => { live = false }
    }, [credentialId, appReady, version])

    const finished = useEffectEvent((data: { ok: boolean; pages?: number; instagram?: number; error?: string }) => {
        setConnecting(false)
        window.clearInterval(watcher.current)
        if (data.ok) {
            toast.success("Facebook connected", {
                description: `${data.pages} Page${data.pages === 1 ? "" : "s"} and ${data.instagram} Instagram account${data.instagram === 1 ? "" : "s"} available.`,
            })
        } else {
            toast.error("Facebook was not connected", { description: data.error })
        }
        setVersion((current) => current + 1)
    })

    useEffect(() => {
        const onMessage = (event: MessageEvent) => {
            if (event.origin !== window.location.origin || event.data?.source !== "clock-work-meta") return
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
        const url = `/api/meta/connect?credentialId=${encodeURIComponent(credentialId)}&returnTo=${encodeURIComponent(returnTo)}`
        const width = 600
        const height = 760
        const left = Math.round(window.screenX + (window.outerWidth - width) / 2)
        const top = Math.round(window.screenY + (window.outerHeight - height) / 2)
        const popup = window.open(url, "clock-work-meta", `popup,width=${width},height=${height},left=${left},top=${top}`)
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
            setVersion((current) => current + 1)
        }, 700)
    }

    const disconnect = async () => {
        try {
            await disconnectMeta(credentialId)
            onChange(null)
            toast.success("Facebook disconnected", { description: `Clock Work no longer has access to the Pages connected through ${app?.name ?? "this app"}.` })
        } catch {
            toast.error("Could not disconnect Facebook.")
        }
        setConfirming(false)
        setVersion((current) => current + 1)
    }

    const chooseApp = (id: string) => {
        if (!id || id === credentialId) return
        onCredentialChange(id)
        // Each app has its own connected Pages.
        onChange(null)
        setConfirming(false)
    }

    const status = apps.isLoading ? "Checking your Meta apps…"
        : apps.isError ? "Could not load your Meta apps"
            : !appList.length ? "Add your Meta app to connect"
                : showAppDeleted ? "The Meta app saved here was deleted"
                    : !credentialId ? "Choose your Meta app"
                        : !app ? "Checking your Meta apps…"
                            : !connection ? "Checking your Facebook connection…"
                                : connected ? `Connected as ${connection.pages[0].connectedBy}`
                                    : "Not connected yet"
    const needed = !appList.length ? "Add your Meta app first"
        : !app ? "Choose your Meta app"
            : connected && accounts.length ? copy.pick
                : copy.needed

    return (
        <section className={cn("shrink-0 overflow-hidden rounded-xl border bg-card", invalid && "border-destructive")}>
            {/* The focus target: focusing the header brings the message under it into view. */}
            <header ref={ref} tabIndex={-1} className="flex scroll-mt-4 items-center gap-3 px-4 py-3 outline-none">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-background">
                    <Image src={copy.logo} alt="" width={20} height={20} className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{copy.title}</p>
                    {invalid
                        ? <p role="alert" className="text-xs font-medium text-destructive">{needed}</p>
                        : <p className="truncate text-xs text-muted-foreground">{status}</p>}
                </div>
                {connected ? (
                    <div className="flex shrink-0 gap-1">
                        <Button type="button" variant="ghost" size="sm" onClick={connect} disabled={connecting} title="Connect again to add Pages or fix permissions">
                            {connecting ? <Loader2Icon className="size-3.5 animate-spin" /> : <RefreshCwIcon className="size-3.5" />}Reconnect
                        </Button>
                        <Button type="button" variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive" onClick={() => setConfirming(true)} title="Disconnect Facebook" aria-label="Disconnect Facebook">
                            <LogOutIcon className="size-3.5" />
                        </Button>
                    </div>
                ) : connection && (
                    <Button type="button" size="sm" onClick={connect} disabled={connecting} className="shrink-0">
                        {connecting ? <><Loader2Icon className="size-3.5 animate-spin" />Waiting for Facebook…</> : "Connect Facebook"}
                    </Button>
                )}
            </header>

            {appList.length > 0 && (
                <div className="flex items-center gap-2 border-t px-4 py-2.5">
                    <span className="w-16 shrink-0 text-xs font-medium text-muted-foreground">Meta app</span>
                    <Select value={app ? credentialId : ""} onValueChange={chooseApp}>
                        <SelectTrigger size="sm" className="min-w-0 flex-1" aria-label="Meta app" aria-invalid={showAppDeleted || (invalid && !app) || undefined}>
                            <SelectValue placeholder="Choose your Meta app" />
                        </SelectTrigger>
                        <SelectContent>
                            {appList.map((item) => (
                                <SelectItem key={item.id} value={item.id}>
                                    <span className="font-medium">{item.name}</span>
                                    <span className="text-xs text-muted-foreground">{describeCredential("META_APP", item.details)}</span>
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <Button type="button" variant="ghost" size="sm" className="shrink-0 text-muted-foreground" asChild>
                        <Link href={NEW_APP_URL} target="_blank" title="Add another Meta app in a new tab"><PlusIcon className="size-3.5" />Add</Link>
                    </Button>
                </div>
            )}

            {showAppDeleted && (
                <p className="flex items-center gap-1.5 border-t bg-amber-500/5 px-4 py-2.5 text-xs text-amber-700 dark:text-amber-400">
                    <AlertTriangleIcon className="size-3.5 shrink-0" />The Meta app this step used was deleted from Credentials. Choose another, then connect again.
                </p>
            )}

            {confirming && (
                <div className="flex flex-wrap items-center gap-2 border-t bg-destructive/5 px-4 py-2.5 text-sm">
                    <span className="flex-1 text-destructive">Disconnect the Pages connected through {app?.name ?? "this app"}? Steps that post to them will fail until you connect again.</span>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(false)}>Cancel</Button>
                    <Button type="button" variant="destructive" size="sm" onClick={disconnect}>Disconnect</Button>
                </div>
            )}

            {apps.isSuccess && !appList.length && <SetupGuide />}

            {connection && !connected && (
                <p className="border-t px-4 py-3 text-sm text-muted-foreground">{copy.empty}</p>
            )}

            {connected && (
                <div className="border-t px-4 py-3">
                    {accounts.length > 0 ? (
                        <>
                            <Select value={selected ? value : ""} onValueChange={(id) => {
                                const account = accounts.find((item) => item.id === id)
                                if (account) onChange({ id: account.id, name: account.name })
                            }}>
                                <SelectTrigger className="w-full" aria-label={copy.pick}>
                                    <SelectValue placeholder={copy.pick} />
                                </SelectTrigger>
                                <SelectContent>
                                    {accounts.map((account) => (
                                        <SelectItem key={account.id} value={account.id}>
                                            <span className="font-medium">{account.name}</span>
                                            <span className="text-xs text-muted-foreground">{account.detail}</span>
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {value && !selected && (
                                <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                                    <AlertTriangleIcon className="size-3.5" />The account saved in this step is no longer connected. Choose another or reconnect.
                                </p>
                            )}
                        </>
                    ) : (
                        <div className="text-sm">
                            <p className="font-medium">None of your connected Pages has an Instagram account linked.</p>
                            <ol className="mt-1.5 list-decimal space-y-0.5 pl-4 text-muted-foreground">
                                <li>In Instagram, switch to a professional account (Business or Creator).</li>
                                <li>Link it to your Facebook Page in Meta Accounts Center or the Page settings.</li>
                                <li>Press Reconnect here and tick that Page.</li>
                            </ol>
                        </div>
                    )}
                </div>
            )}
        </section>
    )
}

/** Shown until the user has saved a Meta app under Credentials. Everything here is free. */
function SetupGuide() {
    return (
        <div className="space-y-3 border-t bg-muted/30 px-4 py-3 text-sm">
            <p className="text-muted-foreground">
                Posting through Meta is free. Clock Work posts with your own Meta app, so it can only reach the Pages you allow. One-time setup:
            </p>
            <MetaSetupSteps
                last={
                    <>
                        Save the app&apos;s App ID and App Secret (App settings &gt; Basic) in Clock Work. This step picks it up when you come back.
                        <Button type="button" size="sm" className="mt-2 flex w-fit" asChild>
                            <Link href={NEW_APP_URL} target="_blank">Add your Meta app<ArrowUpRightIcon className="size-3.5" /></Link>
                        </Button>
                    </>
                }
            />
            <p className="text-xs text-muted-foreground">{DEVELOPMENT_MODE_NOTE}</p>
        </div>
    )
}
