"use client"

import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import z from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useUpgradeModal } from "@/hooks/use-upgrade";
import { CredentialType } from "@/lib/generated/prisma/enums";
import { useCreateCredential, useSuspenseCredential, useUpdateCredential } from "../hooks/use-credentials";
import { CREDENTIAL_TYPES } from "../credential-types";
import { CredentialLogo } from "./credential-logo";

type FormValues = { name: string; type: CredentialType; value: string };

type Props = {
    initialData?: { id: string; name: string; type: CredentialType };
};

export const CredentialForm = ({ initialData }: Props) => {
    const router = useRouter();
    const createCredential = useCreateCredential();
    const updateCredential = useUpdateCredential();
    const { handleError, modal } = useUpgradeModal();
    const isEdit = !!initialData;

    const form = useForm<FormValues>({
        resolver: zodResolver(z.object({
            name: z.string().trim().min(1, "Name is required"),
            type: z.enum(CredentialType),
            // When editing, a blank key keeps the saved one.
            value: isEdit ? z.string() : z.string().trim().min(1, "API key is required"),
        })),
        defaultValues: {
            name: initialData?.name ?? "",
            type: initialData?.type ?? CredentialType.GEMINI,
            value: "",
        },
    });
    const selectedType = form.watch("type");

    const onSubmit = ({ name, type, value }: FormValues) => {
        if (initialData) {
            updateCredential.mutate(
                { id: initialData.id, name, value: value || undefined },
                { onSuccess: () => router.push("/credentials") },
            );
            return;
        }

        createCredential.mutate({ name, type, value }, {
            onSuccess: () => router.push("/credentials"),
            onError: handleError,
        });
    };

    const isPending = createCredential.isPending || updateCredential.isPending;

    return (
        <div className="p-4 md:px-10 md:py-6">
            {modal}
            <Card className="mx-auto max-w-xl shadow-none">
                <CardHeader>
                    <CardTitle>{isEdit ? "Edit credential" : "New credential"}</CardTitle>
                    <CardDescription>API keys are encrypted before they are stored.</CardDescription>
                </CardHeader>
                <CardContent>
                    <form onSubmit={form.handleSubmit(onSubmit)}>
                        <FieldGroup>
                            <Controller
                                name="name"
                                control={form.control}
                                render={({ field, fieldState }) => (
                                    <Field data-invalid={fieldState.invalid}>
                                        <FieldLabel htmlFor="credential-name">Name</FieldLabel>
                                        <Input {...field} id="credential-name" placeholder="My API key" aria-invalid={fieldState.invalid} />
                                        {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                                    </Field>
                                )}
                            />
                            <Controller
                                name="type"
                                control={form.control}
                                render={({ field }) => (
                                    <Field>
                                        <FieldLabel htmlFor="credential-type">Type</FieldLabel>
                                        <Select value={field.value} onValueChange={(next) => next && field.onChange(next)} disabled={isEdit}>
                                            <SelectTrigger id="credential-type" className="w-full">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {Object.values(CredentialType).map((type) => (
                                                    <SelectItem key={type} value={type}>
                                                        <CredentialLogo type={type} />
                                                        {CREDENTIAL_TYPES[type].label}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </Field>
                                )}
                            />
                            <Controller
                                name="value"
                                control={form.control}
                                render={({ field, fieldState }) => (
                                    <Field data-invalid={fieldState.invalid}>
                                        <FieldLabel htmlFor="credential-value">API key</FieldLabel>
                                        <Input
                                            {...field}
                                            id="credential-value"
                                            type="password"
                                            autoComplete="new-password"
                                            placeholder={isEdit ? "Leave blank to keep the current key" : CREDENTIAL_TYPES[selectedType].placeholder}
                                            aria-invalid={fieldState.invalid}
                                        />
                                        {isEdit && <FieldDescription>The saved key is never shown again.</FieldDescription>}
                                        {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                                    </Field>
                                )}
                            />
                            <div className="flex justify-end gap-2">
                                <Button type="button" variant="outline" asChild>
                                    <Link href="/credentials">Cancel</Link>
                                </Button>
                                <Button type="submit" disabled={isPending}>
                                    {isEdit ? "Save changes" : "Create credential"}
                                </Button>
                            </div>
                        </FieldGroup>
                    </form>
                </CardContent>
            </Card>
        </div>
    );
};

export const CredentialEditor = ({ id }: { id: string }) => {
    const { data } = useSuspenseCredential(id);

    return <CredentialForm key={data.id} initialData={data} />;
};
