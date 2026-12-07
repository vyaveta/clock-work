"use client"

import Link from "next/link";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { CredentialType } from "@/lib/generated/prisma/enums";
import { useCredentialsByType } from "../hooks/use-credentials";
import { CREDENTIAL_TYPES } from "../credential-types";

type Props = {
    type: CredentialType;
    enabled: boolean;
    value: string;
    onChange: (value: string) => void;
    error?: { message?: string };
};

export const CredentialSelect = ({ type, enabled, value, onChange, error }: Props) => {
    const { data: credentials, isLoading } = useCredentialsByType(type, enabled);
    const { label } = CREDENTIAL_TYPES[type];

    return (
        <Field data-invalid={!!error}>
            <FieldLabel>{label} credential <span className="text-xs font-normal text-muted-foreground">Required</span></FieldLabel>
            <Select
                value={value}
                // Radix emits "" while the options are still loading; keep the saved choice.
                onValueChange={(next) => next && onChange(next)}
                disabled={isLoading || !credentials?.length}
            >
                <SelectTrigger className="w-full" aria-invalid={!!error}>
                    <SelectValue placeholder={isLoading ? "Loading credentials…" : "Choose a credential…"} />
                </SelectTrigger>
                <SelectContent>
                    {credentials?.map((credential) => (
                        <SelectItem key={credential.id} value={credential.id}>{credential.name}</SelectItem>
                    ))}
                </SelectContent>
            </Select>
            {error && <FieldError errors={[error]} />}
            <FieldDescription>
                <Link href="/credentials/new" target="_blank" className="underline">Add a {label} credential</Link>
            </FieldDescription>
        </Field>
    );
};
