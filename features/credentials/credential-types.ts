import type { CredentialType } from "@/lib/generated/prisma/enums";

export const CREDENTIAL_TYPES: Record<CredentialType, { label: string; logo: string | null; placeholder: string }> = {
    OPENAI: { label: "OpenAI", logo: "/logos/openai.svg", placeholder: "sk-..." },
    GEMINI: { label: "Gemini", logo: "/logos/gemini.svg", placeholder: "AIza..." },
    ANTHROPIC: { label: "Anthropic", logo: "/logos/anthropic.svg", placeholder: "sk-ant-..." },
    GROQ: { label: "Groq", logo: null, placeholder: "gsk_..." },
};
