"use client"

import { Suspense, useRef, useState, type ChangeEvent, type FormEvent } from "react"
import Image from "next/image"
import Link from "next/link"
import { ErrorBoundary } from "react-error-boundary"
import type { inferRouterOutputs } from "@trpc/server"
import {
    AlertTriangleIcon, CameraIcon, HistoryIcon, KeyRoundIcon, Loader2Icon, LogOutIcon, MonitorIcon, RefreshCwIcon,
    SmartphoneIcon, Trash2Icon, UploadIcon, WorkflowIcon, type LucideIcon,
} from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { UserAvatar } from "@/components/user-avatar"
import { cn } from "@/lib/utils"
import { RelativeTime } from "@/features/executions/components/history/client-bits"
import { connectGoogleInPopup } from "@/features/google/popup"
import type { AppRouter } from "@/trpc/routers/_app"
import { MAX_NAME_LENGTH } from "../limits"
import { AVATAR_ACCEPT, toAvatarDataUrl } from "../lib/avatar-image"
import { describeDevice, displayIp } from "../lib/device"
import {
    useRefreshProfile, useRevokeOtherSessions, useRevokeSession, useSuspenseProfile, useUpdateImage, useUpdateName,
} from "../hooks/use-profile"
import { ChangePasswordDialog, SetPasswordDialog } from "./password-dialogs"

type Profile = inferRouterOutputs<AppRouter>["profile"]["get"]

// A fixed locale and time zone, so the server and the browser write the same date.
const monthYear = (date: Date) => date.toLocaleDateString("en", { month: "long", year: "numeric", timeZone: "UTC" })
const shortDate = (date: Date) => date.toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })

/* ---------- Page frame ---------- */

export const ProfileView = () => (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        <ErrorBoundary fallback={<ProfileError />}>
            <Suspense fallback={<ProfileLoading />}>
                <ProfilePage />
            </Suspense>
        </ErrorBoundary>
    </div>
)

function ProfilePage() {
    const { data } = useSuspenseProfile()
    const photo = usePhotoUpload()
    return (
        <>
            {photo.input}
            <ProfileHeader profile={data} photo={photo} />
            <DetailsSection user={data.user} photo={photo} />
            <SignInSection profile={data} />
            <DevicesSection sessions={data.sessions} />
        </>
    )
}

function Section({ title, description, action, children }: {
    title: string
    description: string
    action?: React.ReactNode
    children: React.ReactNode
}) {
    return (
        <section className="overflow-hidden rounded-xl border bg-card">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
                <div className="min-w-0">
                    <h2 className="font-medium">{title}</h2>
                    <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
                </div>
                {action}
            </header>
            <div className="divide-y">{children}</div>
        </section>
    )
}

/* ---------- Photo ---------- */

type PhotoUpload = ReturnType<typeof usePhotoUpload>

/** One hidden file input, shared by the big avatar and the photo buttons. */
function usePhotoUpload() {
    const inputRef = useRef<HTMLInputElement>(null)
    const update = useUpdateImage()
    const [reading, setReading] = useState(false)

    const onChange = async (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0]
        // Cleared, so choosing the same file again still counts as a change.
        event.target.value = ""
        if (!file) return
        setReading(true)
        try {
            const image = await toAvatarDataUrl(file)
            update.mutate({ image })
        } catch (error) {
            toast.error("Could not use that photo", { description: error instanceof Error ? error.message : undefined })
        } finally {
            setReading(false)
        }
    }

    return {
        input: (
            <input ref={inputRef} type="file" accept={AVATAR_ACCEPT} onChange={onChange} className="hidden" tabIndex={-1} aria-hidden />
        ),
        choose: () => inputRef.current?.click(),
        remove: () => update.mutate({ image: null }),
        uploading: reading || (update.isPending && update.variables?.image !== null),
        removing: update.isPending && update.variables?.image === null,
    }
}

/* ---------- Header ---------- */

function ProfileHeader({ profile, photo }: { profile: Profile; photo: PhotoUpload }) {
    const { user, counts } = profile
    const busy = photo.uploading || photo.removing
    return (
        <section className="overflow-hidden rounded-xl border bg-card">
            <div aria-hidden className="h-20 bg-linear-to-r from-primary/30 via-primary/10 to-transparent sm:h-24" />
            <div className="flex flex-wrap items-end gap-x-4 gap-y-3 px-5 pb-5">
                <button
                    type="button"
                    onClick={photo.choose}
                    disabled={busy}
                    className="group/photo relative -mt-10 shrink-0 rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    aria-label="Change your photo"
                    title="Change your photo"
                >
                    <UserAvatar
                        name={user.name}
                        image={user.image}
                        className="size-20 ring-4 ring-card sm:size-24"
                        fallbackClassName="text-2xl sm:text-3xl"
                    />
                    <span className={cn(
                        "absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white opacity-0 transition-opacity",
                        "group-hover/photo:opacity-100 group-focus-visible/photo:opacity-100",
                        busy && "opacity-100",
                    )}>
                        {busy ? <Loader2Icon className="size-5 animate-spin" /> : <CameraIcon className="size-5" />}
                    </span>
                </button>
                <div className="min-w-0 flex-1 basis-56">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <h1 className="truncate text-2xl font-semibold tracking-tight">{user.name}</h1>
                        {user.role === "ADMIN" && <Badge>Admin</Badge>}
                    </div>
                    <p className="truncate text-sm text-muted-foreground">{user.email}</p>
                </div>
                <p className="text-xs text-muted-foreground">Member since {monthYear(user.createdAt)}</p>
            </div>
            <div className="grid grid-cols-3 divide-x border-t">
                <Count href="/workflows" icon={WorkflowIcon} label="Workflows" value={counts.workflows} />
                <Count href="/credentials" icon={KeyRoundIcon} label="Credentials" value={counts.credentials} />
                <Count href="/executions" icon={HistoryIcon} label="Runs" value={counts.executions} />
            </div>
        </section>
    )
}

function Count({ href, icon: Icon, label, value }: { href: string; icon: LucideIcon; label: string; value: number }) {
    return (
        <Link href={href} className="group/count px-4 py-3 outline-none transition-colors hover:bg-accent/50 focus-visible:bg-accent/50 sm:px-5">
            <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Icon className="size-3.5" />{label}
            </p>
            <p className="mt-1 text-xl font-semibold tracking-tight tabular-nums group-hover/count:text-primary">
                {value.toLocaleString("en")}
            </p>
        </Link>
    )
}

/* ---------- Details ---------- */

function DetailsSection({ user, photo }: { user: Profile["user"]; photo: PhotoUpload }) {
    return (
        <Section title="Your details" description="How you appear in Clock Work.">
            <NameForm name={user.name} />
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
                <div className="min-w-0 flex-1 basis-60">
                    <p className="text-sm font-medium">Email</p>
                    <p className="mt-0.5 text-sm text-muted-foreground">You sign in with this address.</p>
                </div>
                <p className="min-w-0 truncate text-sm font-medium">{user.email}</p>
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
                <div className="flex min-w-0 flex-1 basis-60 items-center gap-3">
                    <UserAvatar name={user.name} image={user.image} className="size-10" />
                    <div className="min-w-0">
                        <p className="text-sm font-medium">Photo</p>
                        <p className="mt-0.5 text-sm text-muted-foreground">PNG, JPEG, WebP or GIF. It&apos;s cropped to a square.</p>
                    </div>
                </div>
                <div className="flex shrink-0 gap-2">
                    <Button variant="outline" size="sm" onClick={photo.choose} disabled={photo.uploading || photo.removing}>
                        {photo.uploading ? <Loader2Icon className="animate-spin" /> : <UploadIcon />}
                        {user.image ? "Change photo" : "Upload photo"}
                    </Button>
                    {user.image && (
                        <Button variant="ghost" size="sm" onClick={photo.remove} disabled={photo.uploading || photo.removing} className="text-muted-foreground">
                            {photo.removing ? <Loader2Icon className="animate-spin" /> : <Trash2Icon />}
                            Remove
                        </Button>
                    )}
                </div>
            </div>
        </Section>
    )
}

function NameForm({ name }: { name: string }) {
    const save = useUpdateName()
    const [value, setValue] = useState(name)
    const [problem, setProblem] = useState<string | null>(null)
    // The saved name can change (here or in another tab); the field follows it.
    const [shownName, setShownName] = useState(name)
    if (name !== shownName) {
        setShownName(name)
        setValue(name)
    }

    const cleaned = value.trim().replace(/\s+/g, " ")
    const changed = cleaned !== name

    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (!cleaned) return setProblem("Enter your name.")
        if (!changed) return
        save.mutate({ name: cleaned }, {
            onError: (error) => {
                if (error.data?.field === "name") setProblem(error.message)
            },
        })
    }

    return (
        <form onSubmit={submit} noValidate className="px-5 py-4">
            <Field data-invalid={!!problem || undefined}>
                <FieldLabel htmlFor="profile-name">Name</FieldLabel>
                <div className="flex flex-wrap gap-2">
                    <Input
                        id="profile-name"
                        value={value}
                        onChange={(event) => { setValue(event.target.value); setProblem(null) }}
                        maxLength={MAX_NAME_LENGTH}
                        autoComplete="name"
                        aria-invalid={!!problem}
                        disabled={save.isPending}
                        className="min-w-0 flex-1 basis-56"
                    />
                    <Button type="submit" disabled={!changed || save.isPending}>
                        {save.isPending && <Loader2Icon className="animate-spin" />}
                        Save name
                    </Button>
                </div>
                {problem ? <FieldError>{problem}</FieldError> : <FieldDescription>Shown in the sidebar and to the admin.</FieldDescription>}
            </Field>
        </form>
    )
}

/* ---------- Sign-in methods ---------- */

function MethodRow({ icon, title, badges, description, action }: {
    icon: React.ReactNode
    title: string
    badges?: React.ReactNode
    description: React.ReactNode
    action: React.ReactNode
}) {
    return (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-background">{icon}</span>
            <div className="min-w-0 flex-1 basis-56">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">{title}{badges}</p>
                <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
            </div>
            <div className="shrink-0">{action}</div>
        </div>
    )
}

function SignInSection({ profile }: { profile: Profile }) {
    const { user, hasPassword, google } = profile
    const refresh = useRefreshProfile()
    const [dialog, setDialog] = useState<"change" | "set" | null>(null)
    const [connecting, setConnecting] = useState(false)

    const connect = async () => {
        setConnecting(true)
        const result = await connectGoogleInPopup().catch(() => ({ ok: false, error: "Could not open Google." }))
        await refresh()
        setConnecting(false)
        if (result.error) toast.error("Google was not connected", { description: result.error.replaceAll("_", " ") })
        else if (result.ok) toast.success("Google connected")
    }

    const googleLogo = <Image src="/logos/google.svg" alt="" width={18} height={18} className="size-4.5" />
    const connectButton = (label: string, variant: "outline" | "ghost") => (
        <Button variant={variant} size="sm" onClick={connect} disabled={connecting} className={cn(variant === "ghost" && "text-muted-foreground")}>
            {connecting ? <Loader2Icon className="animate-spin" /> : variant === "ghost" && <RefreshCwIcon />}
            {connecting ? "Waiting for Google…" : label}
        </Button>
    )

    return (
        <Section title="Sign-in methods" description="The ways you can sign in to Clock Work.">
            <MethodRow
                icon={<KeyRoundIcon className="size-4 text-muted-foreground" />}
                title="Password"
                badges={!hasPassword && <Badge variant="outline">Not set</Badge>}
                description={hasPassword
                    ? "Sign in with your email and password."
                    : "You sign in with Google. Set a password to sign in without it, too."}
                action={(
                    <Button variant="outline" size="sm" onClick={() => setDialog(hasPassword ? "change" : "set")}>
                        {hasPassword ? "Change password" : "Set a password"}
                    </Button>
                )}
            />
            {google.length ? google.map((account) => (
                <MethodRow
                    key={account.id}
                    icon={googleLogo}
                    title={account.email ? `Google · ${account.email}` : "Google"}
                    badges={(
                        <>
                            {account.gmail && <Badge variant="secondary">Gmail</Badge>}
                            {account.sheets && <Badge variant="secondary">Sheets</Badge>}
                        </>
                    )}
                    description={`Connected ${shortDate(account.connectedAt)}. ${account.gmail || account.sheets
                        ? "Your workflows can use the services shown."
                        : "Reconnect to let your workflows use Gmail and Sheets."}`}
                    action={connectButton("Reconnect", "ghost")}
                />
            )) : (
                <MethodRow
                    icon={googleLogo}
                    title="Google"
                    badges={<Badge variant="outline">Not connected</Badge>}
                    description="Sign in with Google, and let your workflows send Gmail and use Google Sheets."
                    action={connectButton("Connect Google", "outline")}
                />
            )}
            <ChangePasswordDialog email={user.email} open={dialog === "change"} onOpenChange={(open) => !open && setDialog(null)} />
            <SetPasswordDialog email={user.email} open={dialog === "set"} onOpenChange={(open) => !open && setDialog(null)} />
        </Section>
    )
}

/* ---------- Devices ---------- */

function DevicesSection({ sessions }: { sessions: Profile["sessions"] }) {
    const revoke = useRevokeSession()
    const revokeOthers = useRevokeOtherSessions()
    const others = sessions.filter((session) => !session.current).length

    return (
        <Section
            title="Where you're signed in"
            description="Sign out of a device you don't use or don't recognize."
            action={others > 0 && (
                <Button variant="outline" size="sm" onClick={() => revokeOthers.mutate()} disabled={revokeOthers.isPending}>
                    {revokeOthers.isPending ? <Loader2Icon className="animate-spin" /> : <LogOutIcon />}
                    Sign out of all other devices
                </Button>
            )}
        >
            {sessions.map((session) => {
                const device = describeDevice(session.userAgent)
                const ip = displayIp(session.ipAddress)
                const Icon = device.mobile ? SmartphoneIcon : MonitorIcon
                const signingOut = revoke.isPending && revoke.variables?.id === session.id
                return (
                    <div key={session.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
                        <span className={cn(
                            "flex size-9 shrink-0 items-center justify-center rounded-lg border",
                            session.current ? "border-primary/30 bg-primary/10 text-primary" : "bg-background text-muted-foreground",
                        )}>
                            <Icon className="size-4" />
                        </span>
                        <div className="min-w-0 flex-1 basis-56">
                            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
                                {device.name}
                                {session.current && <Badge variant="secondary">This device</Badge>}
                            </p>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                                Signed in <RelativeTime date={session.createdAt} />
                                {ip && <> · {ip}</>}
                            </p>
                        </div>
                        {!session.current && (
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => revoke.mutate({ id: session.id })}
                                disabled={signingOut || revokeOthers.isPending}
                                className="shrink-0 text-muted-foreground"
                            >
                                {signingOut ? <Loader2Icon className="animate-spin" /> : <LogOutIcon />}
                                Sign out
                            </Button>
                        )}
                    </div>
                )
            })}
            <p className="bg-muted/30 px-5 py-3 text-xs text-muted-foreground">
                A device you sign out of has to sign in again. Changing your password can sign out every other device at once.
            </p>
        </Section>
    )
}

/* ---------- Loading and errors ---------- */

function ProfileLoading() {
    return (
        <div className="space-y-6" aria-busy aria-label="Loading your profile">
            <div className="overflow-hidden rounded-xl border bg-card">
                <Skeleton className="h-20 rounded-none sm:h-24" />
                <div className="flex items-end gap-4 px-5 pb-5">
                    <Skeleton className="-mt-10 size-20 rounded-full ring-4 ring-card sm:size-24" />
                    <div className="flex-1 space-y-2">
                        <Skeleton className="h-6 w-48" />
                        <Skeleton className="h-4 w-60" />
                    </div>
                </div>
                <div className="grid grid-cols-3 divide-x border-t">
                    {Array.from({ length: 3 }, (_, index) => (
                        <div key={index} className="space-y-2 px-5 py-3">
                            <Skeleton className="h-3 w-16" />
                            <Skeleton className="h-6 w-10" />
                        </div>
                    ))}
                </div>
            </div>
            {Array.from({ length: 3 }, (_, index) => (
                <div key={index} className="space-y-3 rounded-xl border bg-card p-5">
                    <Skeleton className="h-4 w-36" />
                    <Skeleton className="h-3 w-2/3" />
                    <Skeleton className="h-9 w-full" />
                </div>
            ))}
        </div>
    )
}

function ProfileError() {
    return (
        <div className="flex flex-col items-center rounded-xl border border-destructive/25 bg-destructive/5 px-6 py-14 text-center">
            <AlertTriangleIcon className="size-5 text-destructive" />
            <p className="mt-2 text-sm font-medium">Your profile couldn&apos;t load</p>
            <p className="mt-1 text-xs text-muted-foreground">Refresh the page to try again.</p>
        </div>
    )
}
