"use client"

import { useEffect, useEffectEvent, useRef, useState } from "react"
import Image from "next/image"
import { AlertTriangleIcon, ArrowUpRightIcon, CheckIcon, CopyIcon, Loader2Icon, LogOutIcon, RefreshCwIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { disconnectMeta, getMetaConnection, type MetaConnection } from "../actions"

export type MetaAccount = { id: string; name: string }
type Kind = "facebook" | "instagram"

const COPY: Record<Kind, { title: string; logo: string; empty: string; pick: string }> = {
    facebook: {
        title: "Facebook Page",
        logo: "/logos/facebook.svg",
        empty: "Connect Facebook and choose the Pages Clock Work may post to. Personal profiles cannot be posted to through Meta's API.",
        pick: "Choose a Page",
    },
    instagram: {
        title: "Instagram account",
        logo: "/logos/instagram.svg",
        empty: "Instagram posts go through the Facebook Page your Instagram professional account is linked to. Connect Facebook and tick that Page.",
        pick: "Choose an Instagram account",
    },
}

function accountsFor(kind: Kind, connection: MetaConnection | null) {
    const pages = connection?.pages ?? []
    return kind === "facebook"
        ? pages.map((page) => ({ id: page.pageId, name: page.name, detail: page.instagramUsername ? `Instagram @${page.instagramUsername} linked` : "Facebook Page" }))
        : pages.filter((page) => page.instagramId).map((page) => ({ id: page.instagramId!, name: `@${page.instagramUsername ?? page.instagramId}`, detail: `Through the ${page.name} Page` }))
}

/** Connect Facebook in a popup, then pick the Page or Instagram account a node posts to. */
export function MetaAccountPanel({ kind, value, onChange, onConnection }: {
    kind: Kind
    value?: string
    onChange: (account: MetaAccount | null) => void
    /** Lets the dialog react to the connection, e.g. whether uploads can reach Instagram. */
    onConnection?: (connection: MetaConnection) => void
}) {
    const [connection, setConnection] = useState<MetaConnection | null>(null)
    const [version, setVersion] = useState(0)
    const [connecting, setConnecting] = useState(false)
    const [confirming, setConfirming] = useState(false)
    const watcher = useRef<number | undefined>(undefined)
    const copy = COPY[kind]
    const accounts = accountsFor(kind, connection)
    const selected = accounts.find((account) => account.id === value)

    const loaded = useEffectEvent((next: MetaConnection) => {
        setConnection(next)
        onConnection?.(next)
        const options = accountsFor(kind, next)
        // One account to choose from: choose it.
        if (!value && options.length === 1) onChange({ id: options[0].id, name: options[0].name })
    })

    useEffect(() => {
        let live = true
        getMetaConnection().then((next) => live && loaded(next)).catch(() => live && toast.error("Could not check the Facebook connection."))
        return () => { live = false }
    }, [version])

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
        const url = `/api/meta/connect?returnTo=${encodeURIComponent(window.location.pathname + window.location.search)}`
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
            await disconnectMeta()
            onChange(null)
            toast.success("Facebook disconnected", { description: "Clock Work no longer has access to your Pages." })
        } catch {
            toast.error("Could not disconnect Facebook.")
        }
        setConfirming(false)
        setVersion((current) => current + 1)
    }

    const connected = (connection?.pages.length ?? 0) > 0

    return (
        <section className="overflow-hidden rounded-xl border bg-card">
            <header className="flex items-center gap-3 px-4 py-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-background">
                    <Image src={copy.logo} alt="" width={20} height={20} className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{copy.title}</p>
                    <p className="truncate text-xs text-muted-foreground">
                        {!connection ? "Checking your Facebook connection…"
                            : connected ? `Connected as ${connection.pages[0].connectedBy}`
                                : !connection.configured ? "Not set up on this server yet"
                                    : "Not connected"}
                    </p>
                </div>
                {connected ? (
                    <div className="flex shrink-0 gap-1">
                        {connection?.configured && (
                            <Button type="button" variant="ghost" size="sm" onClick={connect} disabled={connecting} title="Connect again to add Pages or fix permissions">
                                {connecting ? <Loader2Icon className="size-3.5 animate-spin" /> : <RefreshCwIcon className="size-3.5" />}Reconnect
                            </Button>
                        )}
                        <Button type="button" variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive" onClick={() => setConfirming(true)} title="Disconnect Facebook" aria-label="Disconnect Facebook">
                            <LogOutIcon className="size-3.5" />
                        </Button>
                    </div>
                ) : connection?.configured && (
                    <Button type="button" size="sm" onClick={connect} disabled={connecting} className="shrink-0">
                        {connecting ? <><Loader2Icon className="size-3.5 animate-spin" />Waiting for Facebook…</> : "Connect Facebook"}
                    </Button>
                )}
            </header>

            {confirming && (
                <div className="flex flex-wrap items-center gap-2 border-t bg-destructive/5 px-4 py-2.5 text-sm">
                    <span className="flex-1 text-destructive">Disconnect every Page? Workflows that post to them will fail until you connect again.</span>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(false)}>Cancel</Button>
                    <Button type="button" variant="destructive" size="sm" onClick={disconnect}>Disconnect</Button>
                </div>
            )}

            {connection && !connection.configured && !connected && <SetupGuide />}

            {connection?.configured && !connected && (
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
                                    <AlertTriangleIcon className="size-3.5" />The account saved in this node is no longer connected. Choose another or reconnect.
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

/** Shown until META_APP_ID and META_APP_SECRET are set. Everything here is free. */
function SetupGuide() {
    const [copied, setCopied] = useState(false)
    const redirect = typeof window === "undefined" ? "/api/meta/callback" : `${window.location.origin}/api/meta/callback`
    const copyRedirect = async () => {
        await navigator.clipboard.writeText(redirect)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
    }

    return (
        <div className="space-y-3 border-t bg-muted/30 px-4 py-3 text-sm">
            <p className="text-muted-foreground">Posting through Meta is free, but each Clock Work server needs its own Meta app. One-time setup:</p>
            <ol className="list-decimal space-y-2 pl-4">
                <li>
                    Create an app at{" "}
                    <a href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-medium text-primary hover:underline">
                        developers.facebook.com<ArrowUpRightIcon className="size-3" />
                    </a>{" "}
                    with the use cases for managing a Page and Instagram content.
                </li>
                <li>
                    Under Facebook Login, add this as a valid OAuth redirect URI:
                    <span className="mt-1 flex items-center gap-1 rounded-md border bg-background py-1 pr-1 pl-2">
                        <code className="min-w-0 flex-1 truncate font-mono text-xs">{redirect}</code>
                        <Button type="button" variant="ghost" size="icon" className={cn("size-6", copied && "text-primary")} onClick={copyRedirect} aria-label="Copy redirect URI">
                            {copied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
                        </Button>
                    </span>
                </li>
                <li>
                    Put the app&apos;s ID and secret in <code className="font-mono text-xs">.env</code> as{" "}
                    <code className="font-mono text-xs">META_APP_ID</code> and <code className="font-mono text-xs">META_APP_SECRET</code>, then restart Clock Work.
                </li>
            </ol>
            <p className="text-xs text-muted-foreground">
                While the app is in development mode, only people you add as app testers can connect. Meta&apos;s App Review, also free, opens it to everyone.
            </p>
        </div>
    )
}
