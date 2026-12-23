"use client"

/* eslint-disable @next/next/no-img-element -- the picture is drawn on request and held in the page, so there is nothing for next/image to fetch or resize */

import { useEffect, useState } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { DownloadIcon } from "lucide-react"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"
import { CardError, SHAPES, prepareCard, type Card } from "../lib/card"

/** Long enough that typing does not ask for a picture per letter, short enough to feel live. */
const PAUSE_MS = 450

function useSettled(value: string) {
    const [settled, setSettled] = useState(value)
    useEffect(() => {
        const timer = setTimeout(() => setSettled(value), PAUSE_MS)
        return () => clearTimeout(timer)
    }, [value])
    return settled
}

async function draw(body: string, signal: AbortSignal) {
    const response = await fetch("/api/cards/preview", { method: "POST", headers: { "content-type": "application/json" }, body, signal })
    if (!response.ok) {
        const answer = await response.json().catch(() => null) as { message?: string } | null
        throw new CardError(answer?.message ?? "The preview could not be drawn. Try again in a moment.")
    }
    const picture = await response.blob()
    return new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as string)
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(picture)
    })
}

/** Why a card can't be drawn, without asking the server. */
function problemWith(card: Card, sample: boolean) {
    try {
        prepareCard(card, { photoLater: sample })
        return null
    } catch (error) {
        if (error instanceof CardError) return error.message
        throw error
    }
}

/** Draws a card as it is being set up. `sample` puts a made-up picture where the card has none yet. */
export function useCardPreview(card: Card, sample: boolean, enabled: boolean) {
    const problem = problemWith(card, sample)
    const wanted = JSON.stringify({ ...card, sample })
    const settled = useSettled(wanted)
    const query = useQuery({
        queryKey: ["card-preview", settled],
        queryFn: ({ signal }) => draw(settled, signal),
        enabled: enabled && !problem && settled === wanted,
        // The last picture stays until the next one is there.
        placeholderData: keepPreviousData,
        staleTime: Infinity,
        gcTime: 2 * 60_000,
        retry: false,
    })
    const failed = query.isError ? query.error instanceof CardError ? query.error.message : "The preview could not be drawn. Check your connection." : null
    return { src: query.data, message: problem ?? failed, drawing: !problem && (query.isFetching || settled !== wanted), current: !problem && settled === wanted && query.isSuccess && !query.isPlaceholderData }
}

export type CardPreviewState = ReturnType<typeof useCardPreview>

export function CardPreview({ preview: { src, message, drawing, current }, card, saveAs, className }: {
    preview: CardPreviewState
    card: Card
    /** Offers the picture as a file with this name: when it is the finished card, without sample words. */
    saveAs?: string
    className?: string
}) {
    const { width, height, label } = SHAPES[card.shape]
    return (
        <div className={className}>
            <div
                className="relative mx-auto overflow-hidden rounded-xl border bg-muted shadow-xs"
                // A tall card is made narrower, so the settings around it stay in view.
                style={{ aspectRatio: `${width} / ${height}`, width: `${Math.min(100, Math.round((width / height) * 125))}%` }}
                aria-busy={drawing}
            >
                {src && <img src={src} alt={`Preview of the ${label.toLowerCase()} card`} className={cn("size-full object-contain transition-opacity", (drawing || message) && "opacity-60")} />}
                {drawing && <span className="absolute inset-0 flex items-center justify-center"><Spinner className="size-5 text-foreground/70" /></span>}
            </div>
            {message && <p role="status" className="mt-2 text-xs text-destructive">{message}</p>}
            {saveAs && src && current && (
                <a href={src} download={saveAs} className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
                    <DownloadIcon className="size-3.5" /> Save this picture
                </a>
            )}
        </div>
    )
}
