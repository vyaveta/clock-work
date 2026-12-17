"use client"

import { useState } from "react";
import { FileTextIcon, FilmIcon, ImageOffIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatLabel } from "../lib/format";
import { assetSrc } from "../lib/urls";
import type { Asset } from "../types";

type Shown = Pick<Asset, "id" | "kind" | "hasThumb" | "mimeType">;

/**
 * An asset from the signed-in person's assets, shown as the small picture by default: a picture itself, a frame from a
 * video, or an icon for a document. They are served only to their owner, so a plain image tag is used, not the
 * optimising Image component.
 */
export function AssetThumb({ asset, size = "thumb", alt = "", className }: { asset: Shown; size?: "full" | "thumb"; alt?: string; className?: string }) {
    const [failed, setFailed] = useState<string | null>(null);

    if (asset.kind === "document") {
        return (
            <span className={cn("flex flex-col items-center justify-center gap-1.5 bg-muted text-muted-foreground", className)} role="img" aria-label={alt || "A document"}>
                <FileTextIcon className="size-1/3 min-w-5" />
                <span className="text-[11px] font-semibold tracking-wide">{formatLabel(asset)}</span>
            </span>
        );
    }
    if (failed === asset.id || (asset.kind === "video" && !asset.hasThumb)) {
        const Icon = asset.kind === "video" ? FilmIcon : ImageOffIcon;
        return (
            <span className={cn("flex items-center justify-center bg-muted text-muted-foreground", className)} role="img" aria-label={alt || (asset.kind === "video" ? "A video" : "The picture could not be loaded")}>
                <Icon className="size-1/3 min-w-4" />
            </span>
        );
    }
    return (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={assetSrc(asset.id, asset.kind === "video" ? "thumb" : size)} alt={alt} loading="lazy" decoding="async" onError={() => setFailed(asset.id)} className={cn("bg-muted object-cover", className)} />
    );
}
