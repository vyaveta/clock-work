"use client"

import { useState, type FormEvent } from "react"
import { BanIcon, FileTextIcon, GaugeIcon, Loader2Icon, SendIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Textarea } from "@/components/ui/textarea"
import { FILE_NUMBER_RANGES, type FileNumbers, type OwnFileNumbers } from "@/features/documents/limits"
import { CopyButton } from "@/features/executions/components/history/client-bits"
import { MAX_EXECUTION_LIMIT, NO_LIMIT, formatCount, limitText, proLimits, toAllowance, type LimitDefaults } from "@/features/executions/limits"
import { GoogleAccountPanel } from "@/features/google/components/google-account-panel"
import { useEmailInvite } from "@/features/waitlist/hooks/use-waitlist"
import { useBanUser, useSetUserExecutionLimits, useSetUserFileLimits } from "../hooks/use-admin"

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
                                data-pika="secret"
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

/* ---------- Limits of one account ---------- */

type Mode = "default" | "custom" | "none"
type Choice = { mode: Mode; text: string }
/** The numbers a field takes. */
type Range = { least: number; most: number }
const RUNS: Range = { least: 0, most: MAX_EXECUTION_LIMIT }

/** What is saved for an account, as the dialog shows it: null follows the default, -1 is no limit. */
const choiceOf = (own: number | null): Choice => (own === null
    ? { mode: "default", text: "" }
    : own < 0
        ? { mode: "none", text: "" }
        : { mode: "custom", text: String(own) })

/** What to save for a choice. Undefined while a custom number isn't a whole number in range. */
function savedValue(choice: Choice, { least, most }: Range = RUNS): number | null | undefined {
    if (choice.mode === "default") return null
    if (choice.mode === "none") return NO_LIMIT
    const number = Number(choice.text)
    return choice.text.trim() !== "" && Number.isInteger(number) && number >= least && number <= most ? number : undefined
}

/** One limit's three choices: the same as everyone, a number of their own, or no limit. */
function LimitChoice({ id, label, choice, onChange, follows, fallback, disabled, range = RUNS, counts = "executions" }: {
    id: string
    label: string
    choice: Choice
    onChange: (choice: Choice) => void
    /** Whose numbers the account follows without limits of its own: "everyone", or "Pro accounts" on the Pro plan. */
    follows: string
    /** What those numbers are, in words. */
    fallback: string
    disabled: boolean
    range?: Range
    /** What it is a number of. */
    counts?: string
}) {
    const invalid = choice.mode === "custom" && savedValue(choice, range) === undefined
    // An empty field only keeps Save off; the hint is for something typed that doesn't work.
    const typedWrong = invalid && choice.text.trim() !== ""
    return (
        <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{label}</legend>
            <RadioGroup value={choice.mode} onValueChange={(mode) => onChange({ ...choice, mode: mode as Mode })} disabled={disabled}>
                <div className="flex items-center gap-2">
                    <RadioGroupItem value="default" id={`${id}-default`} />
                    <Label htmlFor={`${id}-default`} className="font-normal">
                        Same as {follows} <span className="text-muted-foreground">({fallback})</span>
                    </Label>
                </div>
                <div className="flex items-center gap-2">
                    <RadioGroupItem value="custom" id={`${id}-custom`} />
                    <Label htmlFor={`${id}-custom`} className="font-normal">Only</Label>
                    <Input
                        type="number"
                        inputMode="numeric"
                        min={range.least}
                        max={range.most}
                        step={1}
                        value={choice.text}
                        placeholder="Number"
                        onChange={(event) => onChange({ mode: "custom", text: event.target.value })}
                        onFocus={() => { if (choice.mode !== "custom") onChange({ ...choice, mode: "custom" }) }}
                        disabled={disabled}
                        aria-label={`${label}: number of ${counts}`}
                        aria-invalid={typedWrong}
                        className="h-8 w-24"
                    />
                </div>
                <div className="flex items-center gap-2">
                    <RadioGroupItem value="none" id={`${id}-none`} />
                    <Label htmlFor={`${id}-none`} className="font-normal">No limit</Label>
                </div>
            </RadioGroup>
            {typedWrong && <p className="text-xs text-destructive">Enter a whole number from {range.least} to {formatCount(range.most)}.</p>}
        </fieldset>
    )
}

/** Gives one account limits of its own, or puts it back on the numbers everyone follows. */
export function ExecutionLimitsDialog({ account, defaults, open, onOpenChange }: {
    account: {
        id: string
        name: string
        dailyExecutionLimit: number | null
        monthlyExecutionLimit: number | null
        executions: { today: number; month: number }
        /** On the Pro plan, an account follows the Pro numbers instead of the free ones. */
        plan?: { name: string }
    } | null
    defaults: LimitDefaults
    open: boolean
    onOpenChange: (open: boolean) => void
}) {
    const save = useSetUserExecutionLimits()
    const [daily, setDaily] = useState<Choice>(choiceOf(null))
    const [monthly, setMonthly] = useState<Choice>(choiceOf(null))

    // Each opening starts from what is saved for the account.
    const [wasOpen, setWasOpen] = useState(open)
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open && account) {
            setDaily(choiceOf(account.dailyExecutionLimit))
            setMonthly(choiceOf(account.monthlyExecutionLimit))
        }
    }

    const nextDaily = savedValue(daily)
    const nextMonthly = savedValue(monthly)
    const valid = nextDaily !== undefined && nextMonthly !== undefined
    const unchanged = !!account && nextDaily === account.dailyExecutionLimit && nextMonthly === account.monthlyExecutionLimit
    const firstName = account?.name.split(/\s+/)[0] || "them"
    const onPro = account?.plan?.name === "pro"
    const follows = onPro ? proLimits(defaults) : defaults

    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (!account || nextDaily === undefined || nextMonthly === undefined) return
        save.mutate({ userId: account.id, daily: nextDaily, monthly: nextMonthly }, { onSuccess: () => onOpenChange(false) })
    }

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!save.isPending) onOpenChange(next) }}>
            <DialogContent>
                <form onSubmit={submit} className="grid gap-4">
                    <DialogHeader>
                        <DialogTitle>Execution limits for {account?.name}</DialogTitle>
                        <DialogDescription>
                            How often {firstName}&apos;s workflows may run. Days and months are counted in UTC.
                        </DialogDescription>
                    </DialogHeader>
                    {account && (
                        <p className="rounded-lg bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
                            So far: <span className="font-medium tabular-nums text-foreground">{formatCount(account.executions.today)}</span> today
                            and <span className="font-medium tabular-nums text-foreground">{formatCount(account.executions.month)}</span> this month.
                        </p>
                    )}
                    <LimitChoice id="limit-day" label="Per day" choice={daily} onChange={setDaily} follows={onPro ? "Pro accounts" : "everyone"} fallback={limitText(toAllowance(follows.daily))} disabled={save.isPending} />
                    <LimitChoice id="limit-month" label="Per month" choice={monthly} onChange={setMonthly} follows={onPro ? "Pro accounts" : "everyone"} fallback={limitText(toAllowance(follows.monthly))} disabled={save.isPending} />
                    {(nextDaily === 0 || nextMonthly === 0) && (
                        <p className="text-xs text-amber-700 dark:text-amber-400">A limit of 0 stops all of {firstName}&apos;s workflows until you change it.</p>
                    )}
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={save.isPending}>Cancel</Button>
                        <Button type="submit" disabled={!valid || unchanged || save.isPending}>
                            {save.isPending ? <Loader2Icon className="size-4 animate-spin" /> : <GaugeIcon className="size-4" />}
                            Save limits
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}

/** The same for the files one account gives Pika to read. */
export function FileLimitsDialog({ account, everyone, open, onOpenChange }: {
    account: { id: string; name: string; files: { count: number | null; own: OwnFileNumbers | null } } | null
    everyone: FileNumbers
    open: boolean
    onOpenChange: (open: boolean) => void
}) {
    const save = useSetUserFileLimits()
    const [files, setFiles] = useState<Choice>(choiceOf(null))
    const [pages, setPages] = useState<Choice>(choiceOf(null))

    // Each opening starts from what is saved for the account.
    const [wasOpen, setWasOpen] = useState(open)
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open && account) {
            setFiles(choiceOf(account.files.own?.files ?? null))
            setPages(choiceOf(account.files.own?.pages ?? null))
        }
    }

    const nextFiles = savedValue(files, FILE_NUMBER_RANGES.files)
    const nextPages = savedValue(pages, FILE_NUMBER_RANGES.pages)
    const valid = nextFiles !== undefined && nextPages !== undefined
    const unchanged = !!account && nextFiles === (account.files.own?.files ?? null) && nextPages === (account.files.own?.pages ?? null)
    const firstName = account?.name.split(/\s+/)[0] || "them"
    const count = account?.files.count ?? null
    const most = nextFiles === undefined ? null : toAllowance(nextFiles ?? everyone.files)

    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (!account || nextFiles === undefined || nextPages === undefined) return
        save.mutate({ userId: account.id, files: nextFiles, pages: nextPages }, { onSuccess: () => onOpenChange(false) })
    }

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!save.isPending) onOpenChange(next) }}>
            <DialogContent>
                <form onSubmit={submit} className="grid gap-4">
                    <DialogHeader>
                        <DialogTitle>File limits for {account?.name}</DialogTitle>
                        <DialogDescription>
                            How many PDF and Word files {firstName} can keep to talk to Pika about, and how long each may be.
                        </DialogDescription>
                    </DialogHeader>
                    {count !== null && (
                        <p className="rounded-lg bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
                            So far: <span className="font-medium tabular-nums text-foreground">{formatCount(count)}</span>{" "}
                            {count === 1 ? "file" : "files"}.
                        </p>
                    )}
                    <LimitChoice id="limit-files" label="Files" choice={files} onChange={setFiles} follows="everyone" fallback={limitText(toAllowance(everyone.files))} disabled={save.isPending} range={FILE_NUMBER_RANGES.files} counts="files" />
                    <LimitChoice id="limit-pages" label="Pages in one file" choice={pages} onChange={setPages} follows="everyone" fallback={limitText(toAllowance(everyone.pages))} disabled={save.isPending} range={FILE_NUMBER_RANGES.pages} counts="pages" />
                    {most === 0
                        ? <p className="text-xs text-amber-700 dark:text-amber-400">With 0, {firstName} can&apos;t add files. {count ? "The ones they have stay." : ""}</p>
                        : most !== null && count !== null && count > most && (
                            <p className="text-xs text-muted-foreground">
                                That&apos;s fewer than the {formatCount(count)} files {firstName} has. They keep those, and can add another once they have fewer than {formatCount(most)}.
                            </p>
                        )}
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={save.isPending}>Cancel</Button>
                        <Button type="submit" disabled={!valid || unchanged || save.isPending}>
                            {save.isPending ? <Loader2Icon className="size-4 animate-spin" /> : <FileTextIcon className="size-4" />}
                            Save limits
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}
