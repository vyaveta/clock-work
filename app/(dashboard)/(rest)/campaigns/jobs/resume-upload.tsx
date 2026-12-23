"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function ResumeUpload({ existing }: { existing?: { fileName: string; sizeBytes: number; updatedAt: string } }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const upload = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      const formData = new FormData();
      formData.set("resume", file);
      const response = await fetch("/api/campaign/resume", { method: "POST", body: formData });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not upload resume.");
      toast.success("Resume uploaded");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not upload resume.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="flex items-center gap-3">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
        <FileText className="size-4 text-muted-foreground" />
      </div>
      <div className="min-w-0 flex-1">
        {existing ? (
          <>
            <p className="truncate text-sm font-medium">{existing.fileName}</p>
            <p className="text-xs text-muted-foreground">{(existing.sizeBytes / 1024).toFixed(0)} KB · updated {new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(existing.updatedAt))}</p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">No resume yet. PDF, up to 10 MB, private to you.</p>
        )}
      </div>
      <input ref={inputRef} type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(event) => void upload(event.target.files?.[0])} />
      <Button type="button" size="sm" variant={existing ? "outline" : "default"} data-pika="theirs" disabled={busy} onClick={() => inputRef.current?.click()}>
        <Upload className="size-4" />{busy ? "Uploading…" : existing ? "Replace" : "Upload PDF"}
      </Button>
    </div>
  );
}
