import "server-only";
import prisma from "@/lib/db";
import { extractResumeText } from "@/features/campaigns/server/resume-text";
import { careerIsEmpty } from "../profile";
import { analysisPrompt, ANALYZE_SYSTEM, MIN_RESUME_CHARS, normalizeAnalysis, RESUME_READ_CHARS, resumeSchema } from "../resume-analysis";
import { askForObject, careerModel, CareerError } from "./ai";

/**
 * Reads the person's uploaded resume with the AI they chose and returns what it says as a profile. Nothing is saved:
 * the form shows it, the person checks it, and saving is their step.
 */
export async function analyzeResume(userId: string, wanted: { provider?: unknown; model?: unknown; credentialId?: unknown }) {
    // The choice first, so a wrong one is reported before the PDF is read.
    const model = await careerModel(userId, wanted);
    const resume = await prisma.resumeAsset.findUnique({ where: { userId }, select: { content: true } });
    if (!resume) throw new CareerError("Upload your resume first.");

    let text: string;
    try {
        text = await extractResumeText(resume.content, RESUME_READ_CHARS);
    } catch (error) {
        console.error("Could not read the resume PDF", (error as { name?: string } | null)?.name);
        throw new CareerError("That PDF could not be read. Upload it again, or fill in your details by hand.", 422);
    }
    if (text.length < MIN_RESUME_CHARS) {
        throw new CareerError("No text could be read from your resume. It may be a scanned picture. Upload a PDF with selectable text, or fill in your details by hand.", 422);
    }

    const output = await askForObject(model, {
        system: ANALYZE_SYSTEM,
        prompt: analysisPrompt(text, new Date().toISOString().slice(0, 10)),
        schema: resumeSchema,
        maxOutputTokens: 4096,
    });
    const career = normalizeAnalysis(output);
    if (careerIsEmpty(career)) throw new CareerError("Nothing could be read from this resume. Fill in your details by hand.", 422);
    return { career };
}
