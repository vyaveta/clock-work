import Image from "next/image";
import { AudioWaveformIcon, CloudIcon, CpuIcon, DatabaseIcon, KeyIcon, RouteIcon, ScanSearchIcon, SpeechIcon, TvMinimalPlayIcon, ZapIcon, type LucideIcon } from "lucide-react";
import type { CredentialType } from "@/lib/generated/prisma/enums";
import { cn } from "@/lib/utils";
import { CREDENTIAL_TYPES } from "../credential-types";

// Services with no logo file use the same icon as their step.
const ICONS: Partial<Record<CredentialType, LucideIcon>> = { GROQ: ZapIcon, OPENROUTER: RouteIcon, CLOUDFLARE: CloudIcon, NVIDIA: CpuIcon, APIFY: ScanSearchIcon, YOUTUBE: TvMinimalPlayIcon, ELEVENLABS: AudioWaveformIcon, GOOGLE_TTS: SpeechIcon, VECTOR_DB: DatabaseIcon };

export const CredentialLogo = ({ type, className }: { type: CredentialType; className?: string }) => {
    const { logo, label } = CREDENTIAL_TYPES[type];
    const Icon = ICONS[type] ?? KeyIcon;

    return logo
        ? <Image src={logo} alt={label} width={20} height={20} className={cn("size-5", className)} />
        : <Icon className={cn("size-5 text-muted-foreground", className)} aria-label={label} />;
};

/** The logo on a rounded tile, as node icons are shown elsewhere. */
export const CredentialTile = ({ type, className }: { type: CredentialType; className?: string }) => (
    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl border bg-background shadow-xs", className)}>
        <CredentialLogo type={type} />
    </span>
);
