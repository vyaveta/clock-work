"use client"

import { useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { Pencil, UserRound } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { buildSignature, defaultInstructions, type CampaignProfile } from "@/features/campaigns/profile"
import { parseDoNotContact } from "@/features/campaigns/send-limits"

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1 text-sm font-medium">
      {label}
      {children}
      {hint && <span className="block text-xs font-normal text-muted-foreground">{hint}</span>}
    </label>
  )
}

/** Candidate details plus the instructions the AI follows for every draft. */
export function EmailSettingsDialog({ profile, open, onOpenChange, focus = "details" }: {
  profile: CampaignProfile
  open: boolean
  onOpenChange: (open: boolean) => void
  focus?: "details" | "instructions"
}) {
  const router = useRouter()
  const [form, setForm] = useState(profile)
  const [instructions, setInstructions] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  // What was saved when the form opened, to tell the person's changes from the app's (see `doNotContactWas`).
  const [saved, setSaved] = useState(profile)

  const [wasOpen, setWasOpen] = useState(false)

  // Filled in on opening only. The page refreshes on its own while emails are written and answers come in, which must
  // not undo what is being typed.
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setForm(profile)
      setSaved(profile)
      // An empty saved value means "default", shown here so it can be edited.
      setInstructions(profile.instructions || defaultInstructions(profile))
      setError("")
    }
  }

  const set = (key: keyof CampaignProfile, value: string) => setForm((current) => ({ ...current, [key]: value }))

  const save = async () => {
    setSaving(true)
    setError("")
    // Unchanged default text is stored as empty, so it keeps following the details.
    const untouchedDefault = !saved.instructions && instructions === defaultInstructions(saved)
    const custom = untouchedDefault || instructions.trim() === defaultInstructions(form).trim() ? "" : instructions.trim()
    try {
      const response = await fetch("/api/campaign/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        // The app adds addresses to the Never email list too. With the list as it was, those added meanwhile are kept.
        body: JSON.stringify({ ...form, instructions: custom, doNotContactWas: saved.doNotContact }),
      })
      const result = await response.json() as { error?: string }
      if (!response.ok) throw new Error(result.error || "Could not save.")
      toast.success("Saved. New drafts will use these details.")
      onOpenChange(false)
      router.refresh()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Your details and email instructions</DialogTitle>
          <DialogDescription>
            Your details become the signature of every email, so drafts never end with placeholders. The instructions
            tell the AI how to write.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <Row label="Full name"><Input value={form.name} autoFocus={focus === "details"} onChange={(event) => set("name", event.target.value)} placeholder="Jane Doe" /></Row>
          <Row label="Phone (optional)"><Input value={form.phone} onChange={(event) => set("phone", event.target.value)} placeholder="+91 98765 43210" /></Row>
          <Row label="LinkedIn (optional)"><Input value={form.linkedin} onChange={(event) => set("linkedin", event.target.value)} placeholder="https://linkedin.com/in/…" /></Row>
          <Row label="GitHub (optional)"><Input value={form.github} onChange={(event) => set("github", event.target.value)} placeholder="https://github.com/…" /></Row>
          <Row label="Website or portfolio (optional)"><Input value={form.website} onChange={(event) => set("website", event.target.value)} placeholder="https://…" /></Row>
        </div>

        <div className="rounded-lg bg-muted/50 p-3">
          <p className="mb-1 text-xs font-medium text-muted-foreground">Signature preview</p>
          <pre className="font-sans text-sm whitespace-pre-wrap">{form.name ? buildSignature(form) : "Add your name to see it."}</pre>
        </div>

        <Row
          label="Email instructions"
          hint="The job details, your resume and the recipient are added automatically. Describe tone, length and what to highlight."
        >
          <Textarea
            value={instructions}
            autoFocus={focus === "instructions"}
            onChange={(event) => setInstructions(event.target.value)}
            className="min-h-44 font-normal leading-6"
          />
        </Row>
        <div className="flex justify-between gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => setInstructions(defaultInstructions(form))}>
            Reset to the suggested instructions
          </Button>
        </div>

        <Row
          label="Never email (optional)"
          hint="Companies that asked you to stop, or that you don't want to contact. One per line: an address, a domain such as acme.com, or a company name. The app adds addresses your emails come back from."
        >
          <Textarea
            value={form.doNotContact}
            onChange={(event) => set("doNotContact", event.target.value)}
            className="min-h-20 font-normal leading-6"
            placeholder={"hr@acme.com\nacme.com\nAcme Technologies"}
          />
        </Row>

        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => void save()} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Summary card on the campaign page. */
export function ProfileCard({ profile }: { profile: CampaignProfile }) {
  const [open, setOpen] = useState(false)
  const links = [profile.linkedin && "LinkedIn", profile.github && "GitHub", profile.website && "Website"].filter(Boolean)
  const blocked = parseDoNotContact(profile.doNotContact).length
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-sm font-medium">Your details</p>
      <p className="mb-3 text-xs text-muted-foreground">Used as the signature and to guide the AI.</p>
      <div className="flex items-center gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
          <UserRound className="size-4 text-muted-foreground" />
        </div>
        <div className="min-w-0 flex-1">
          {profile.name ? (
            <>
              <p className="truncate text-sm font-medium">{profile.name}</p>
              <p className="truncate text-xs text-muted-foreground">
                {[profile.phone, ...links].filter(Boolean).join(" · ") || "No contact details yet"}
                {profile.instructions ? " · custom instructions" : ""}
                {blocked ? ` · ${blocked} on Never email` : ""}
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Add your name and links before writing emails.</p>
          )}
        </div>
        <Button size="sm" variant={profile.name ? "outline" : "default"} aria-haspopup="dialog" onClick={() => setOpen(true)}>
          <Pencil className="size-4" />{profile.name ? "Edit" : "Add details"}
        </Button>
      </div>
      <EmailSettingsDialog profile={profile} open={open} onOpenChange={setOpen} />
    </div>
  )
}
