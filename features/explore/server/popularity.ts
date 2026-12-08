import "server-only";
import prisma from "@/lib/db";

/**
 * Counts workflows' stars, and the people with a fork of them, again from the rows themselves, so the
 * numbers stay right however stars and forks interleave. Call it after anything that adds or removes
 * a star or a fork.
 *
 * Plain SQL, so `updatedAt` stays as it was: someone else starring a workflow isn't an edit to it,
 * and the owner's list is sorted by it.
 */
export async function recountPopularity(workflowIds: (string | null | undefined)[]) {
    const ids = [...new Set(workflowIds.filter((id): id is string => !!id))];
    if (!ids.length) return;
    await prisma.$executeRaw`
        UPDATE "workflow" AS w
        SET "starCount" = c.stars, "forkCount" = c.forks, "popularity" = c.stars + c.forks
        FROM (
            SELECT t."id",
                (SELECT COUNT(*) FROM "star" s WHERE s."workflowId" = t."id")::int AS stars,
                (SELECT COUNT(DISTINCT f."userId") FROM "workflow" f WHERE f."forkedFromId" = t."id")::int AS forks
            FROM "workflow" t
            WHERE t."id" = ANY(${ids})
        ) AS c
        WHERE w."id" = c."id"`;
}
