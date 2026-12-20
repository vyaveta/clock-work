import "server-only";
import prisma from "@/lib/db";
import { CredentialType } from "@/lib/generated/prisma/enums";
import { isProfilePublic } from "@/features/explore/server/public-data";
import type { CampaignCredential } from "@/features/campaigns/types";
import { getCareer } from "./store";

/**
 * Everything the Career profile page needs, and nothing more: the page is light, so it does not read the job table the
 * campaign page reads. The resume is only described here (its name and size); its text is read when the AI is asked to.
 */
export async function getCareerPage(userId: string) {
    const [career, resume, credentials, profile] = await Promise.all([
        getCareer(userId),
        prisma.resumeAsset.findUnique({ where: { userId }, select: { fileName: true, sizeBytes: true, updatedAt: true } }),
        prisma.credential.findMany({
            where: { userId, type: { in: [CredentialType.GEMINI, CredentialType.GROQ] } },
            orderBy: { updatedAt: "desc" },
            select: { id: true, name: true, type: true },
        }),
        prisma.profile.findUnique({ where: { userId }, select: { isPublic: true } }),
    ]);
    return {
        career,
        resume: resume && { fileName: resume.fileName, sizeBytes: resume.sizeBytes, updatedAt: resume.updatedAt.toISOString() },
        credentials: credentials as CampaignCredential[],
        /** Whether the starred skills can be seen at all: a private profile shows nothing. */
        profilePublic: isProfilePublic(profile),
    };
}
