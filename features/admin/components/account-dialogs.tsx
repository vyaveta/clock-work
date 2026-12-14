"use client"

import { useState, type FormEvent } from "react"
import { BanIcon, Loader2Icon, SendIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { CopyButton } from "@/features/executions/components/history/client-bits"
import { GoogleAccountPanel } from "@/features/google/components/google-account-panel"
import { useEmailInvite } from "@/features/waitlist/hooks/use-waitlist"
import { useBanUser } from "../hooks/use-admin"

export type InviteLink = { name: string; email: string; url: string; token: string; expiresAt: Date; created: boolean }

/** The page that opens the link: `/invite?token=…` on this same site. */
export const inviteUrl = (token: string) => new URL(`/invite?token=${encodeURIComponent(token)}`, window.location.origin).toString()

/** Emails the invite from the admin's own Gmail. */
function EmailInvite({ token }: { token: string }) {
    const send = useEmailInvite()
    return (
        <div className="space-y-2 border-t pt-3">
            <GoogleAccountPanel need="gmail" />
            <Button type="button" variant="outline" className="w-full" disabled={send.isPending || send.isSuccess} onClick={() => send.mutate({ token })}>
                {send.isPending ? <Loader2Icon className="size-4 animate-spin" /> : <SendIcon className="size-4" />}
                {send.isSuccess ? "Emailed" : "Email it from my Gmail"}
            </Button>
        </div>
    )
}

/** Shows an invite link once, right after it is made: it is not stored where it could be read again. */
export function InviteLinkDialog({ invite, open, onOpenChange }: {
    invite: InviteLink | null
    open: boolean
    onOpenChange: (open: boolean) => void
}) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                {invite && (
                    <>
                        <DialogHeader>
                            <DialogTitle>{invite.created ? `Account created for ${invite.name}` : `New invite link for ${invite.name}`}</DialogTitle>
                            <DialogDescription>
                                Send this link to {invite.email}. They open it, choose a password and are signed in.
                            </DialogDescription>
                        </DialogHeader>
                        <div className="flex items-center gap-2">
                            <Input
                                readOnly
                                value={invite.url}
                                aria-label="Invite link"
                                onFocus={(event) => event.target.select()}
                                className="min-w-0 flex-1 font-mono text-xs"
                            />
                            <CopyButton value={invite.url} label="Copy link" className="shrink-0" />
                        </div>
                        <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                            <li>
                                It works once, until {invite.expiresAt.toLocaleDateString(undefined, { day: "numeric", month: "long" })}.
                                {invite.created ? " If it runs out, make a new one from the account's menu." : " Older links for this account no longer work."}
                            </li>
                            <li>Anyone with the link can set the password, so send it only to them.</li>
                        </ul>
                        {/* Keyed by the link, so a new one can be sent even after the last was. */}
                        <EmailInvite key={invite.token} token={invite.token} />
                        <DialogFooter>
                            <Button onClick={() => onOpenChange(false)}>Done</Button>
                        </DialogFooter>
                    </>
                )}
            </DialogContent>
        </Dialog>
    )
}

export function BanDialog({ user, open, onOpenChange }: {
    user: { id: string; name: string; invitePending?: boolean } | null
    open: boolean
    onOpenChange: (open: boolean) => void
}) {
    const ban = useBanUser()
    const [reason, setReason] = useState("")

    // Each opening starts with an empty reason.
    const [wasOpen, setWasOpen] = useState(open)
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) setReason("")
    }

    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (!user) return
        ban.mutate({ userId: user.id, reason: reason.trim() || undefined }, { onSuccess: () => onOpenChange(false) })
    }
    const firstName = user?.name.split(/\s+/)[0] || "them"

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!ban.isPending) onOpenChange(next) }}>
            <DialogContent>
                <form onSubmit={submit} className="grid gap-4">
                    <DialogHeader>
                        <DialogTitle>Ban {user?.name}?</DialogTitle>
                        <DialogDescription>Nothing is deleted, and you can unban them at any time.</DialogDescription>
                    </DialogHeader>
                    <ul className="list-disc space-y-1 pl-4 text-sm text-muted-foreground">
                        <li>They&apos;re signed out everywhere and can&apos;t sign in again.</li>
                        {user?.invitePending && <li>Their invite link stops working. After an unban you can make a new one.</li>}
                        <li>Their workflows stop running, triggers included, and their campaign emails aren&apos;t sent.</li>
                        <li>Their account still counts toward the account limit.</li>
                    </ul>
                    <Field>
                        <FieldLabel htmlFor="ban-reason">
                            Reason <span className="font-normal text-muted-foreground">(optional, only admins see it)</span>
                        </FieldLabel>
                        <Textarea
                            id="ban-reason"
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                            maxLength={300}
                            rows={3}
                            placeholder="For example: sent spam from a campaign"
                        />
                    </Field>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={ban.isPending}>Cancel</Button>
                        <Button type="submit" variant="destructive" disabled={ban.isPending}>
                            {ban.isPending ? <Loader2Icon className="size-4 animate-spin" /> : <BanIcon className="size-4" />}
                            Ban {firstName}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}
