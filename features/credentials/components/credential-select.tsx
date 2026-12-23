"use client"

import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { CredentialType } from "@/lib/generated/prisma/enums";
import { useCredentialsByType } from "../hooks/use-credentials";
import { CREDENTIAL_TYPES, describeCredential, nounOf, withArticle } from "../credential-types";

type Props = {
    type: CredentialType;
    enabled: boolean;
    value: string;
    onChange: (value: string) => void;
    error?: { message?: string };
};

export const CredentialSelect = ({ type, enabled, value, onChange, error }: Props) => {
    const { data: credentials, isLoading } = useCredentialsByType(type, enabled);
    const { label, kind } = CREDENTIAL_TYPES[type];
    // "API key" and "webhook URL" keep their capitals mid-sentence.
    const noun = nounOf(kind);
    const missing = !isLoading && !!value && !!credentials && !credentials.some((credential) => credential.id === value);

    return (
        <Field data-invalid={!!error || missing}>
            <FieldLabel>{label} {noun}<span className="text-xs font-normal text-muted-foreground">Required</span></FieldLabel>
            <Select
                value={missing ? "" : value}
                // Radix emits "" while the options are still loading; keep the saved choice.
                onValueChange={(next) => next && onChange(next)}
                disabled={isLoading || !credentials?.length}
            >
                <SelectTrigger className="w-full" aria-invalid={!!error || missing}>
                    <SelectValue data-pika="private" placeholder={isLoading ? "Loading credentials…" : credentials?.length ? "Choose a credential…" : `No ${label} ${noun} saved yet`} />
                </SelectTrigger>
                <SelectContent data-pika="private">
                    {credentials?.map((credential) => {
                        const detail = describeCredential(type, credential.details);
                        return (
                            <SelectItem key={credential.id} value={credential.id}>
                                <span>{credential.name}</span>
                                {detail && <span className="font-mono text-xs text-muted-foreground">{detail}</span>}
                            </SelectItem>
                        );
                    })}
                </SelectContent>
            </Select>
            {missing && <FieldError>The credential saved in this step was deleted. Choose another.</FieldError>}
            {error && <FieldError errors={[error]} />}
            <FieldDescription>
                <Link href={`/credentials/new?type=${type}&from=step`} target="_blank" className="inline-flex items-center gap-1 underline-offset-2 hover:underline">
                    <PlusIcon className="size-3" />Add {withArticle(label)} {noun}
                </Link>
            </FieldDescription>
        </Field>
    );
};
