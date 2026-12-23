"use client"

import { useRef, useState } from "react"
import { Paperclip } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"

export type UploadedFile = { id: string; name: string; sizeBytes: number }

/** Uploads one file to /api/files; the parent keeps the returned id. */
export function UploadFileButton({ onUploaded, label = "Upload file", accept = ".pdf,.doc,.docx,.txt,.png,.jpg,.jpeg" }: {
  onUploaded: (file: UploadedFile) => void
  label?: string
  accept?: string
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  const upload = async (file?: File) => {
    if (!file) return
    setBusy(true)
    try {
      const formData = new FormData()
      formData.set("file", file)
      const response = await fetch("/api/files", { method: "POST", body: formData })
      const result = await response.json() as UploadedFile & { error?: string }
      if (!response.ok) throw new Error(result.error || "Upload failed.")
      onUploaded(result)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed.")
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ""
    }
  }

  return (
    <>
      <input ref={inputRef} type="file" accept={accept} className="sr-only" onChange={(event) => void upload(event.target.files?.[0])} />
      <Button type="button" variant="outline" size="sm" data-pika="theirs" disabled={busy} onClick={() => inputRef.current?.click()}>
        <Paperclip className="size-4" />{busy ? "Uploading…" : label}
      </Button>
    </>
  )
}
