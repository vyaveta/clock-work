import "server-only";
import { ANSWER_SYSTEM, answerPrompt, answerSchema, cleanAnswer, cleanMissing, countWords, fitToLimit, type AnswerRequest } from "../answer";
import { careerIsEmpty, careerToText } from "../profile";
import { askForObject, careerModel, CareerError } from "./ai";
import { getCareer } from "./store";

/** Writes the answer to one question of a job application, from the person's saved details, with the AI they chose. */
export async function writeAnswer(userId: string, request: AnswerRequest, wanted: { provider?: unknown; model?: unknown; credentialId?: unknown }) {
    const career = await getCareer(userId);
    if (careerIsEmpty(career)) throw new CareerError("Add your details first, or let the AI read your resume.");
    const model = await careerModel(userId, wanted);

    const output = await askForObject(model, {
        system: ANSWER_SYSTEM,
        prompt: answerPrompt(request, careerToText(career)),
        schema: answerSchema,
        maxOutputTokens: 1500,
    });
    const { text, trimmed } = fitToLimit(cleanAnswer(output.answer), request.maxChars);
    const missing = cleanMissing(output.missing);
    // Nothing to say and nothing missing: the AI gave back an empty answer.
    if (!text && !missing.length) throw new CareerError("The AI did not write an answer. Try again, or choose another model.", 502);
    return { answer: text, missing, words: countWords(text), characters: text.length, trimmed };
}
