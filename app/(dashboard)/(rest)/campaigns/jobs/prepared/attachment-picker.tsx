"use client"

import { useState } from "react"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { UploadFileButton } from "@/features/files/components/upload-file-button"
import type { OutreachDraft } from "@/lib/outreach"

export type DraftAttachment = NonNullable<OutreachDraft["attachment"]>

/** Per email: the campaign resume, another uploaded file, or nothing. Saved with the draft. */
export function AttachmentPicker({ value, resumeName, onChange, saveLabel = "Save edits" }: {
  value: DraftAttachment
  resumeName: string | null
  onChange: (value: DraftAttachment) => void
  /** The button that saves the email, named in the hint. */
  saveLabel?: string
}) {
  const [choosing, setChoosing] = useState(false)
  const selected = choosing ? "file" : value.type

  return (
    <div className="space-y-2 rounded-xl border bg-background p-3">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Attachment</p>
      <NativeSelect
        aria-label="Attachment"
        size="sm"
        value={selected}
        onChange={(event) => {
          const next = event.target.value
          setChoosing(next === "file" && value.type !== "file")
          if (next === "resume" || next === "none") onChange({ type: next })
        }}
      >
        <NativeSelectOption value="resume">{resumeName ? `My resume (${resumeName})` : "My resume (none uploaded)"}</NativeSelectOption>
        <NativeSelectOption value="file">A different file</NativeSelectOption>
        <NativeSelectOption value="none">No attachment</NativeSelectOption>
      </NativeSelect>
      {value.type === "file" && !choosing && <p className="truncate text-sm">{value.fileName}</p>}
      {selected === "file" && (
        <UploadFileButton
          label={value.type === "file" ? "Choose another" : "Upload file"}
          onUploaded={(file) => { setChoosing(false); onChange({ type: "file", fileId: file.id, fileName: file.name }) }}
        />
      )}
      {selected === "resume" && !resumeName && <p className="text-xs text-destructive">Upload a resume on the campaign page, or pick another option.</p>}
      <p className="text-xs leading-5 text-muted-foreground">Applies to this email only. Saved when you press {saveLabel} or Send.</p>
    </div>
  )
}
