"use client"

import { CameraIcon, CheckCircle2Icon, CircleDashedIcon, TriangleAlertIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { RelativeTime } from "@/features/executions/components/history/client-bits";
import { instagramProblem } from "../lib/format";
import type { Asset } from "../types";

/** "Used 2 times" or "Not used yet": what the next unused asset is chosen by. */
export function UsedBadge({ asset }: { asset: Pick<Asset, "usedCount" | "lastUsedAt"> }) {
    if (!asset.usedCount) {
        return <Badge variant="secondary" className="gap-1"><CircleDashedIcon className="size-3" />Not used yet</Badge>;
    }
    // On a narrow card (inside a container, see AssetCard) there is no room for "2 times · 3 days ago": it would push the
    // card's menu button out of view. So it shrinks to "2×" there and the time is dropped (the full date stays in the
    // tooltip); the text is cut with an ellipsis only as a last resort.
    return (
        <Badge variant="outline" className="min-w-0 shrink gap-1 bg-background/90" suppressHydrationWarning title={asset.lastUsedAt ? `Last used ${asset.lastUsedAt.toLocaleString()}` : undefined}>
            <CheckCircle2Icon className="size-3 shrink-0 text-emerald-600" />
            <span className="truncate">
                Used{" "}
                {asset.usedCount === 1 ? "once" : (
                    <>
                        <span className="@max-[15rem]:hidden">{asset.usedCount} times</span>
                        <span className="hidden @max-[15rem]:inline">{asset.usedCount}×</span>
                    </>
                )}
                {asset.lastUsedAt && <span className="text-muted-foreground @max-[15rem]:hidden"> · <RelativeTime date={asset.lastUsedAt} /></span>}
            </span>
        </Badge>
    );
}

/** Whether Instagram takes a picture or a video as it is, and if not, why. Documents are not for Instagram: no badge. */
export function InstagramBadge({ asset }: { asset: Pick<Asset, "kind" | "width" | "height" | "sizeBytes" | "mimeType" | "durationSeconds"> }) {
    if (asset.kind === "document") return null;
    const problem = instagramProblem(asset);
    const thing = asset.kind === "video" ? "video" : "picture";
    return problem
        ? <Badge variant="outline" className="gap-1 border-amber-500/40 text-amber-700 dark:text-amber-400" title={`Instagram would not take this ${thing}: ${problem.toLowerCase()}.`}><TriangleAlertIcon className="size-3" />{problem}</Badge>
        : <Badge variant="outline" className="gap-1 text-muted-foreground" title={`Instagram takes this ${thing} as it is.`}><CameraIcon className="size-3" />{asset.kind === "video" ? "Fits Instagram Reels" : "Fits Instagram"}</Badge>;
}
