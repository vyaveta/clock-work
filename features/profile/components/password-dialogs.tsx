"use client"

import { useId, useState } from "react"
import { Controller, useForm, type Control, type FieldValues, type Path } from "react-hook-form"
import z from "zod"
import { zodResolver } from "@hookform/resolvers/zod"
import { EyeIcon, EyeOffIcon, KeyRoundIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/ui/spinner"
import { authClient } from "@/lib/auth-client"
import { getAuthErrorMessage } from "@/features/auth/lib/auth-error-message"
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "../limits"
import { useRefreshProfile, useSetPassword } from "../hooks/use-profile"

const newPassword = z.string()
    .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`)
    .max(MAX_PASSWORD_LENGTH, `Use at most ${MAX_PASSWORD_LENGTH} characters`)
const sameAsNew = (values: { newPassword: string; confirmPassword: string }) => values.newPassword === values.confirmPassword
const notMatching = { message: "The passwords don't match", path: ["confirmPassword"] }

const setSchema = z.object({ newPassword, confirmPassword: z.string().min(1, "Type the password again") })
    .refine(sameAsNew, notMatching)
type SetValues = z.infer<typeof setSchema>

const changeSchema = z.object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword,
    confirmPassword: z.string().min(1, "Type the new password again"),
    signOutOthers: z.boolean(),
})
    .refine(sameAsNew, notMatching)
    .refine((values) => values.newPassword !== values.currentPassword, {
        message: "Choose a password that's different from your current one",
        path: ["newPassword"],
    })
type ChangeValues = z.infer<typeof changeSchema>

/** A password input with a button that shows what was typed. One button shows every field in the form. */
function PasswordField<T extends FieldValues>({ control, name, label, autoComplete, shown, onToggleShown, disabled }: {
    control: Control<T>
    name: Path<T>
    label: string
    autoComplete: "current-password" | "new-password"
    shown: boolean
    onToggleShown: () => void
    disabled: boolean
}) {
    const id = useId()
    return (
        <Controller
            name={name}
            control={control}
            render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                    <FieldLabel htmlFor={id}>{label}</FieldLabel>
                    <div className="relative">
                        <Input
                            {...field}
                            id={id}
                            type={shown ? "text" : "password"}
                            autoComplete={autoComplete}
                            aria-invalid={fieldState.invalid}
                            // Read-only rather than disabled while sending, so a field the server rejects can take focus.
                            readOnly={disabled}
                            className="pr-9"
                        />
                        <button
                            type="button"
                            onClick={onToggleShown}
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
}

function FormProblem({ message }: { message: string | null }) {
    if (!message) return null
    return (
        <div role="alert" aria-live="polite" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {message}
        </div>
    )
}

/* ---------- Change ---------- */

export function ChangePasswordDialog({ email, open, onOpenChange }: {
    email: string
    open: boolean
    onOpenChange: (open: boolean) => void
}) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Change password</DialogTitle>
                    <DialogDescription>The password you sign in with as {email}.</DialogDescription>
                </DialogHeader>
                {/* Mounted only while open, so the form starts empty each time. */}
                <ChangePasswordForm email={email} onDone={() => onOpenChange(false)} />
            </DialogContent>
        </Dialog>
    )
}

function ChangePasswordForm({ email, onDone }: { email: string; onDone: () => void }) {
    const refresh = useRefreshProfile()
    const [shown, setShown] = useState(false)
    const [problem, setProblem] = useState<string | null>(null)
    const form = useForm<ChangeValues>({
        resolver: zodResolver(changeSchema),
        defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "", signOutOthers: true },
    })
    const pending = form.formState.isSubmitting

    const onSubmit = async (values: ChangeValues) => {
        setProblem(null)
        try {
            const { error } = await authClient.changePassword({
                currentPassword: values.currentPassword,
                newPassword: values.newPassword,
                revokeOtherSessions: values.signOutOthers,
            })
            if (error) {
                if (error.code === "INVALID_PASSWORD") {
                    form.setError("currentPassword", { message: "That isn't your current password" }, { shouldFocus: true })
                } else {
                    setProblem(getAuthErrorMessage(error, "We couldn't change your password. Please try again."))
                }
                return
            }
            await refresh()
            toast.success("Password changed", {
                description: values.signOutOthers ? "Your other devices were signed out." : "Use it the next time you sign in.",
            })
            onDone()
        } catch (caught) {
            setProblem(getAuthErrorMessage(caught, "We couldn't change your password. Please try again."))
        }
    }

    const toggle = () => setShown((value) => !value)
    return (
        <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
            {/* Lets a password manager update the password saved for this address. */}
            <input type="email" name="email" value={email} autoComplete="username" readOnly hidden />
            <FieldGroup>
                <PasswordField control={form.control} name="currentPassword" label="Current password" autoComplete="current-password" shown={shown} onToggleShown={toggle} disabled={pending} />
                <PasswordField control={form.control} name="newPassword" label="New password" autoComplete="new-password" shown={shown} onToggleShown={toggle} disabled={pending} />
                <PasswordField control={form.control} name="confirmPassword" label="Confirm new password" autoComplete="new-password" shown={shown} onToggleShown={toggle} disabled={pending} />
                <Controller
                    name="signOutOthers"
                    control={form.control}
                    render={({ field }) => (
                        <div className="flex items-start gap-2.5">
                            <Checkbox
                                id="sign-out-others"
                                checked={field.value}
                                onCheckedChange={(checked) => field.onChange(checked === true)}
                                disabled={pending}
                                className="mt-0.5"
                            />
                            <div className="grid gap-0.5">
                                <Label htmlFor="sign-out-others" className="font-normal">Sign out of my other devices</Label>
                                <p className="text-xs text-muted-foreground">Do this if someone else might know your old password.</p>
                            </div>
                        </div>
                    )}
                />
                <FormProblem message={problem} />
            </FieldGroup>
            <DialogFooter className="mt-6">
                <Button type="button" variant="outline" onClick={onDone} disabled={pending}>Cancel</Button>
                <Button type="submit" disabled={pending}>
                    {pending ? <><Spinner />Changing…</> : <><KeyRoundIcon />Change password</>}
                </Button>
            </DialogFooter>
        </form>
    )
}

/* ---------- Set (accounts made with Google) ---------- */

export function SetPasswordDialog({ email, open, onOpenChange }: {
    email: string
    open: boolean
    onOpenChange: (open: boolean) => void
}) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Set a password</DialogTitle>
                    <DialogDescription>
                        Then you can also sign in with {email} and this password, without Google.
                    </DialogDescription>
                </DialogHeader>
                <SetPasswordForm email={email} onDone={() => onOpenChange(false)} />
            </DialogContent>
        </Dialog>
    )
}

function SetPasswordForm({ email, onDone }: { email: string; onDone: () => void }) {
    const setPassword = useSetPassword()
    const [shown, setShown] = useState(false)
    const form = useForm<SetValues>({
        resolver: zodResolver(setSchema),
        defaultValues: { newPassword: "", confirmPassword: "" },
    })
    const pending = form.formState.isSubmitting

    const onSubmit = async (values: SetValues) => {
        try {
            await setPassword.mutateAsync({ newPassword: values.newPassword })
            onDone()
        } catch (error) {
            // Anything but a problem with the password itself is shown as a toast by the hook.
            const field = (error as { data?: { field?: string } }).data?.field
            if (field === "newPassword") form.setError("newPassword", { message: (error as Error).message }, { shouldFocus: true })
        }
    }

    const toggle = () => setShown((value) => !value)
    return (
        <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
            <input type="email" name="email" value={email} autoComplete="username" readOnly hidden />
            <FieldGroup>
                <PasswordField control={form.control} name="newPassword" label="Password" autoComplete="new-password" shown={shown} onToggleShown={toggle} disabled={pending} />
                <PasswordField control={form.control} name="confirmPassword" label="Confirm password" autoComplete="new-password" shown={shown} onToggleShown={toggle} disabled={pending} />
            </FieldGroup>
            <DialogFooter className="mt-6">
                <Button type="button" variant="outline" onClick={onDone} disabled={pending}>Cancel</Button>
                <Button type="submit" disabled={pending}>
                    {pending ? <><Spinner />Saving…</> : <><KeyRoundIcon />Set password</>}
                </Button>
            </DialogFooter>
        </form>
    )
}
