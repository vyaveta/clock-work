"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Controller, useForm } from "react-hook-form"
import z from "zod"
import { zodResolver } from "@hookform/resolvers/zod"
import { CheckIcon, EyeIcon, EyeOffIcon, KeyRoundIcon, LinkIcon, LogOutIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { authClient } from "@/lib/auth-client"
import { getAuthErrorMessage } from "@/features/auth/lib/auth-error-message"

const passwordSchema = z
    .object({
        password: z.string().min(8, "Password must be at least 8 characters").max(128, "Choose a shorter password"),
        confirmPassword: z.string().min(1, "Please confirm your password"),
    })
    .refine((data) => data.password === data.confirmPassword, {
        message: "Passwords do not match",
        path: ["confirmPassword"],
    })

type PasswordSchema = z.infer<typeof passwordSchema>
type Invite = { name: string; email: string }

export function InviteForm({ token, invite, signedInAs }: { token: string; invite: Invite | null; signedInAs: string | null }) {
    if (!invite) return <InviteUnusable />
    if (signedInAs) return <SignedInAsSomeoneElse invite={invite} signedInAs={signedInAs} />
    return <SetPassword token={token} invite={invite} />
}

function SetPassword({ token, invite }: { token: string; invite: Invite }) {
    const router = useRouter()
    const [error, setError] = useState<string | null>(null)
    const [shown, setShown] = useState(false)
    // Set once the password is saved but signing in failed: the link is used up, so the form can't be sent again.
    const [signInProblem, setSignInProblem] = useState<string | null>(null)
    const form = useForm<PasswordSchema>({
        resolver: zodResolver(passwordSchema),
        defaultValues: { password: "", confirmPassword: "" },
    })
    const isPending = form.formState.isSubmitting
    const firstName = invite.name.split(/\s+/)[0] || invite.name

    const onSubmit = async (values: PasswordSchema) => {
        setError(null)
        try {
            const { error: resetError } = await authClient.resetPassword({ newPassword: values.password, token })
            if (resetError) {
                setError(getAuthErrorMessage(resetError, "We couldn’t set your password. Please try again."))
                return
            }
            // The password is set; signing in right away saves a trip to the sign-in page.
            const { error: signInError } = await authClient.signIn.email({ email: invite.email, password: values.password })
            if (signInError) {
                setSignInProblem(getAuthErrorMessage(signInError, "We couldn’t sign you in automatically."))
                return
            }
            router.push("/workflows")
            router.refresh()
        } catch (caught) {
            setError(getAuthErrorMessage(caught, "We couldn’t set your password. Please try again."))
        }
    }

    const passwordField = (name: "password" | "confirmPassword", label: string, id: string) => (
        <Controller
            name={name}
            control={form.control}
            render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                    <FieldLabel htmlFor={id}>{label}</FieldLabel>
                    <div className="relative">
                        <Input
                            {...field}
                            id={id}
                            type={shown ? "text" : "password"}
                            autoComplete="new-password"
                            aria-invalid={fieldState.invalid}
                            disabled={isPending}
                            className="pr-9"
                        />
                        <button
                            type="button"
                            onClick={() => setShown((value) => !value)}
                            className="absolute inset-y-0 right-0 flex items-center pr-2.5 text-muted-foreground transition-colors hover:text-foreground"
                            tabIndex={-1}
                            aria-label={shown ? "Hide passwords" : "Show passwords"}
                        >
                            {shown ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
                        </button>
                    </div>
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
            )}
        />
    )

    if (signInProblem !== null) return <PasswordSet email={invite.email} problem={signInProblem} />

    return (
        <Card>
            <CardHeader className="text-center">
                <CardTitle className="text-xl">Welcome, {firstName}</CardTitle>
                <CardDescription>Choose a password for {invite.email} to finish setting up your account.</CardDescription>
            </CardHeader>
            <CardContent>
                <form onSubmit={form.handleSubmit(onSubmit)}>
                    {/* Lets a password manager save the new password under the right address. */}
                    <input type="email" name="email" value={invite.email} autoComplete="username" readOnly hidden />
                    <FieldGroup>
                        {passwordField("password", "Password", "invite-password")}
                        {passwordField("confirmPassword", "Confirm password", "invite-confirm-password")}
                        {error && (
                            <div role="alert" aria-live="polite" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                                {error}
                            </div>
                        )}
                        <Button type="submit" size="lg" className="w-full" disabled={isPending}>
                            {isPending ? <><Spinner />Setting your password…</> : <><KeyRoundIcon />Set password and sign in</>}
                        </Button>
                    </FieldGroup>
                </form>
            </CardContent>
            <CardFooter className="justify-center">
                <p className="text-sm text-muted-foreground">
                    Already set it?{" "}
                    <Link href="/signin" className="font-medium text-foreground underline-offset-4 hover:underline">Sign in</Link>
                </p>
            </CardFooter>
        </Card>
    )
}

function PasswordSet({ email, problem }: { email: string; problem: string }) {
    return (
        <Card>
            <CardHeader className="text-center">
                <div className="mx-auto mb-1 flex size-10 items-center justify-center rounded-full bg-primary/10">
                    <CheckIcon className="size-4 text-primary" />
                </div>
                <CardTitle className="text-xl">Your password is set</CardTitle>
                <CardDescription>Sign in as {email} with your new password. This invite link won&apos;t work again.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
                <p role="alert" className="rounded-lg border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
                    {problem}
                </p>
                <Button asChild className="w-full">
                    <Link href="/signin">Go to sign in</Link>
                </Button>
            </CardContent>
        </Card>
    )
}

function SignedInAsSomeoneElse({ invite, signedInAs }: { invite: Invite; signedInAs: string }) {
    const router = useRouter()
    const [pending, setPending] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const signOut = async () => {
        setPending(true)
        setError(null)
        const { error: signOutError } = await authClient.signOut()
        if (signOutError) {
            setPending(false)
            setError(getAuthErrorMessage(signOutError, "We couldn’t sign you out. Please try again."))
            return
        }
        // The page then shows the password form for this invite.
        router.refresh()
    }

    return (
        <Card>
            <CardHeader className="text-center">
                <CardTitle className="text-xl">This invite is for someone else</CardTitle>
                <CardDescription>
                    You&apos;re signed in as {signedInAs}, but this link sets the password for {invite.email}.
                    Sign out first, or open the link in a private window.
                </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
                {error && (
                    <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                        {error}
                    </p>
                )}
                <Button variant="outline" disabled={pending} onClick={signOut}>
                    {pending ? <Spinner /> : <LogOutIcon />}
                    Sign out and continue
                </Button>
                <Button variant="ghost" asChild>
                    <Link href="/workflows">Back to my workflows</Link>
                </Button>
            </CardContent>
        </Card>
    )
}

function InviteUnusable() {
    return (
        <Card>
            <CardHeader className="text-center">
                <div className="mx-auto mb-1 flex size-10 items-center justify-center rounded-full bg-muted">
                    <LinkIcon className="size-4 text-muted-foreground" />
                </div>
                <CardTitle className="text-xl">This invite link doesn&apos;t work</CardTitle>
                <CardDescription>
                    It may have expired (links last 7 days), been replaced or cancelled by the admin, or already been used
                    to set a password. Ask the admin for a new link, or sign in if your account is set up.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <Button asChild className="w-full">
                    <Link href="/signin">Go to sign in</Link>
                </Button>
            </CardContent>
        </Card>
    )
}
