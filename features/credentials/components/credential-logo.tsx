import Image from "next/image";
import { KeyIcon } from "lucide-react";
import type { CredentialType } from "@/lib/generated/prisma/enums";
import { CREDENTIAL_TYPES } from "../credential-types";

export const CredentialLogo = ({ type }: { type: CredentialType }) => {
    const { logo, label } = CREDENTIAL_TYPES[type];

    return logo
        ? <Image src={logo} alt={label} width={20} height={20} className="size-5" />
        : <KeyIcon className="size-5 text-muted-foreground" aria-label={label} />;
};
