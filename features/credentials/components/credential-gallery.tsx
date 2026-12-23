"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ArrowRightIcon, KeyRoundIcon, SearchIcon, SearchXIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { CredentialType } from "@/lib/generated/prisma/enums"
import { cn } from "@/lib/utils"
import {
    CATEGORY_HINTS, CATEGORY_LABELS, CREDENTIAL_CATEGORIES, CREDENTIAL_TYPES, CREDENTIAL_TYPE_ORDER, matchesType, nounOf, typesOfSecret, withArticle,
    type CredentialCategory,
} from "../credential-types"
import { CostBadge } from "./cost-badge"
import { CredentialTile } from "./credential-logo"

export type Owned = Partial<Record<CredentialType, number>>

/** Opens in place on a plain click, and as any link otherwise: in a new tab, say. */
const inPlace = (event: React.MouseEvent, open: () => void) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    open()
}

/** A service to connect, as a card. */
export function ServiceCard({ type, owned = 0, href, onPick }: { type: CredentialType; owned?: number; href: string; onPick?: () => void }) {
    const { label, blurb, cost } = CREDENTIAL_TYPES[type]
    return (
        <Link
            href={href}
            onClick={onPick && ((event) => inPlace(event, onPick))}
            className="group flex items-center gap-3 rounded-xl border bg-card p-3 text-left transition-colors outline-none hover:border-primary/40 hover:bg-primary/5 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
            <CredentialTile type={type} />
            <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium group-hover:text-primary">{label}</span>
                    {owned > 0 && <span className="shrink-0 text-xs text-muted-foreground">{owned} saved</span>}
                </span>
                <span className="block truncate text-xs text-muted-foreground">{blurb}</span>
            </span>
            <CostBadge cost={cost} />
        </Link>
    )
}

/** Shown instead of the list when a key was pasted into the search box. */
function PastedKey({ types, onPick }: { types: CredentialType[]; onPick: (type: CredentialType) => void }) {
    const [first] = types
    const several = types.length > 1
    return (
        <div className="rounded-xl border border-primary/40 bg-primary/5 p-5">
            <p className="flex items-center gap-2 font-medium">
                <KeyRoundIcon className="size-4 shrink-0 text-primary" />
                {several ? "This looks like a Google key" : `This looks like ${withArticle(CREDENTIAL_TYPES[first].label)} ${nounOf(CREDENTIAL_TYPES[first].kind)}`}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
                {several ? "Google's keys look the same for all of its services. What did you make it for?" : "It is filled in for you on the next page. Nothing is saved yet."}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
                {types.map((type) => (
                    <Button key={type} size="sm" variant={several ? "outline" : "default"} onClick={() => onPick(type)}>
                        {several ? CREDENTIAL_TYPES[type].label : "Continue"}
                        {!several && <ArrowRightIcon />}
                    </Button>
                ))}
            </div>
        </div>
    )
}

/** Every service, to search or browse. A key can be pasted into the search box too, for people who already have one. */
export function CredentialGallery({ owned, hrefFor, onPick }: {
    owned: Owned
    hrefFor: (type: CredentialType) => string
    onPick: (type: CredentialType, pasted?: string) => void
}) {
    const input = useRef<HTMLInputElement>(null)
    const [text, setText] = useState("")
    const [category, setCategory] = useState<CredentialCategory | null>(null)
    const search = text.trim()
    const pasted = typesOfSecret(search)
    const found = CREDENTIAL_TYPE_ORDER.filter((type) => (!category || CREDENTIAL_TYPES[type].category === category) && (!search || matchesType(type, search)))
    const hasAi = CREDENTIAL_TYPE_ORDER.some((type) => CREDENTIAL_TYPES[type].category === "ai" && owned[type])

    // Ready to type, but not where that opens a keyboard over the list.
    useEffect(() => {
        if (window.matchMedia("(pointer: fine)").matches) input.current?.focus()
    }, [])

    const openFirst = () => {
        if (pasted.length) onPick(pasted[0], search)
        else if (search && found.length) onPick(found[0])
    }

    return (
        <div className="space-y-6">
            <div className="space-y-3">
                <div className="relative">
                    <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        ref={input}
                        // Dots once it is a key, so it can't be read off the screen.
                        type={pasted.length ? "password" : "text"}
                        autoComplete="off"
                        spellCheck={false}
                        value={text}
                        onChange={(event) => setText(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === "Enter") {
                                // Or the same key press would go on to submit the form that opens.
                                event.preventDefault()
                                openFirst()
                            }
                            if (event.key === "Escape") setText("")
                        }}
                        placeholder="Search, or paste a key you have"
                        aria-label="Search for a service, or paste a key"
                        className="h-11 bg-card pl-10 text-base"
                    />
                </div>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kinds of services" data-pika="free">
                    {[null, ...CREDENTIAL_CATEGORIES].map((item) => (
                        <button
                            key={item ?? "all"}
                            type="button"
                            aria-pressed={category === item}
                            onClick={() => setCategory(item)}
                            className={cn(
                                "rounded-full border px-3 py-1 text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                                category === item ? "border-primary bg-primary/10 font-medium text-foreground hover:bg-primary/10" : "text-muted-foreground",
                            )}
                        >
                            {item ? CATEGORY_LABELS[item] : "All"}
                        </button>
                    ))}
                </div>
            </div>

            {pasted.length > 0 ? <PastedKey types={pasted} onPick={(type) => onPick(type, search)} /> : (
                <>
                    {!hasAi && !search && !category && (
                        <p className="rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground">
                            Not sure where to start? One free{" "}
                            <Link href={hrefFor("GEMINI")} onClick={(event) => inPlace(event, () => onPick("GEMINI"))} className="font-medium text-foreground underline underline-offset-2 hover:text-primary">Gemini</Link>{" "}
                            key runs AI steps, builds learning plans, and gives Pika a mind and a voice.
                        </p>
                    )}
                    {CREDENTIAL_CATEGORIES.map((item) => {
                        const types = found.filter((type) => CREDENTIAL_TYPES[type].category === item)
                        return types.length > 0 && (
                            <section key={item} aria-label={CATEGORY_LABELS[item]}>
                                <h2 className="text-sm font-medium">{CATEGORY_LABELS[item]}</h2>
                                <p className="text-xs text-muted-foreground">{CATEGORY_HINTS[item]}</p>
                                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                    {types.map((type) => <ServiceCard key={type} type={type} owned={owned[type]} href={hrefFor(type)} onPick={() => onPick(type)} />)}
                                </div>
                            </section>
                        )
                    })}
                    {found.length === 0 && (
                        <div className="flex flex-col items-center rounded-xl border border-dashed px-6 py-14 text-center">
                            <SearchXIcon className="size-8 text-muted-foreground/60" />
                            <p className="mt-3 font-medium">Nothing matches &ldquo;{search}&rdquo;{category ? ` in ${CATEGORY_LABELS[category]}` : ""}</p>
                            <p className="mt-1 max-w-sm text-sm text-muted-foreground">Clock Work can&apos;t keep a key for it yet. An HTTP request step can still call any public address.</p>
                            <Button variant="outline" size="sm" className="mt-4" onClick={() => { setText(""); setCategory(null) }}>Show all services</Button>
                        </div>
                    )}
                </>
            )}
        </div>
    )
}
