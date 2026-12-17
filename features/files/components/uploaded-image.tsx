"use client"

/* eslint-disable @next/next/no-img-element -- the picture comes from the app's own file route, not a link to allow-list */

import { useState } from "react"
import { ImageIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { uploadedImageUrl } from "../lib/uploaded-ref"

/** A small picture of an uploaded file, or the plain image icon while it cannot be shown. */
export function UploadedImage({ id, className }: { id: string; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null)
  if (failed === id) return <ImageIcon className={cn("size-4 shrink-0 text-muted-foreground", className)} />
  return <img src={uploadedImageUrl(id)} alt="" className={cn("size-8 shrink-0 rounded-md bg-muted object-cover", className)} onError={() => setFailed(id)} />
}
