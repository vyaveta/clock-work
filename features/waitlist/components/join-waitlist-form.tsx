"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation } from "@tanstack/react-query"
import { CheckCircle2Icon, ListPlusIcon } from "lucide-react"
import { Controller, useForm } from "react-hook-form"
import type z from "zod"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { useTRPC } from "@/trpc/client"
import { joinSchema } from "../schema"

type Values = z.input<typeof joinSchema>

/** Shown on the sign-up page while sign-ups are closed. `name` and `email` carry over what was already typed. */
export function JoinWaitlistForm({ name = "", email = "" }: { name?: string; email?: string }) {
    const trpc = useTRPC()
    const join = useMutation(trpc.waitlist.join.mutationOptions())
    const form = useForm<Values, unknown, z.output<typeof joinSchema>>({
        resolver: zodResolver(joinSchema),
        defaultValues: { name, email, note: "", website: "" },
    })

    if (join.data) {
        return (
            <div role="status" className="flex gap-3 rounded-lg border bg-muted/40 p-4 text-sm">
                <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-primary" />
                <div className="min-w-0 space-y-1.5">
                    <p className="font-medium">You&apos;re on the waiting list</p>
                    <p className="break-words text-muted-foreground">
                        If a spot opens, an invite link will be emailed to {join.data.email}. There&apos;s nothing else you need to do.
                    </p>
                </div>
            </div>
        )
    }

    const input = (key: "name" | "email", label: string, props: React.ComponentProps<typeof Input>) => (
        <Controller
            name={key}
            control={form.control}
            render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                    <FieldLabel htmlFor={`waitlist-${key}`}>{label}</FieldLabel>
                    <Input {...props} {...field} id={`waitlist-${key}`} aria-invalid={fieldState.invalid} disabled={join.isPending} />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
            )}
        />
    )

    return (
        <form className="relative" noValidate onSubmit={form.handleSubmit((values) => join.mutate(values))}>
            <FieldGroup>
                {input("name", "Name", { autoComplete: "name", placeholder: "John Doe" })}
                {input("email", "Email", { type: "email", autoComplete: "email", placeholder: "you@example.com" })}
                <Controller
                    name="note"
                    control={form.control}
                    render={({ field, fieldState }) => (
                        <Field data-invalid={fieldState.invalid || undefined}>
                            <FieldLabel htmlFor="waitlist-note">
                                What would you use it for? <span className="font-normal text-muted-foreground">(optional)</span>
                            </FieldLabel>
                            <Textarea {...field} value={field.value ?? ""} id="waitlist-note" rows={3} maxLength={500} className="max-h-40" aria-invalid={fieldState.invalid} disabled={join.isPending} />
                            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                        </Field>
                    )}
                />
                {/* Off screen and skipped by the keyboard and screen readers: only a bot fills it in. */}
                <input type="text" {...form.register("website")} tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[10000px] size-px opacity-0" />

                {join.error && (
                    <div role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                        {join.error.message}
                    </div>
                )}

                <Button type="submit" size="lg" className="w-full" disabled={join.isPending}>
                    {join.isPending ? <><Spinner />Joining…</> : <><ListPlusIcon />Join the waiting list</>}
                </Button>
            </FieldGroup>
        </form>
    )
}
