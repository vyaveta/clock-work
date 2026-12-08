import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import { generateText, Output, type LanguageModel } from "ai";
import z from "zod";
import { NonRetriableError } from "inngest";
import { ObjectId } from "mongodb";
import prisma from "@/lib/db";
import { isBanned } from "@/lib/account-policy";
import { getMongoDatabase } from "@/lib/mongodb";
import { getOutreachCollection, markJobMailSent, type OutreachDraft } from "@/lib/outreach";
import { getCredentialValue } from "@/features/credentials/server/get-credential-value";
import { extractResumeText } from "@/features/campaigns/server/resume-text";
import { sendGmailMessage } from "@/features/executions/components/gmail-send/executor";
import { getCampaignProfile } from "@/features/campaigns/server/profile";
import { buildSignature, cleanEmailBody, defaultInstructions } from "@/features/campaigns/profile";
import { getUploadedFiles, type Attachment } from "@/features/files/server/store";
import { inngest } from "./client";
import { finishExecution, finishStep, startExecution, startStep } from "@/features/executions/server/history";
import { nodeLabel } from "@/features/executions/node-labels";
import { ExecutionStatus } from "@/lib/generated/prisma/enums";

type EventData = { id: string; userId: string; mode: "prepare" | "send"; reuseDraft?: boolean };

// Fixed rules; the user's own instructions decide tone and structure.
const SYSTEM_PROMPT = [
  "You write job application emails to recruiters, in the first person, on behalf of the candidate.",
  "Use only facts found in the resume and the job details. Never invent experience, numbers or skills.",
  "Start with a greeting. Do not write a sign-off or signature: the app adds the candidate's name and links.",
  "Never use placeholders such as [Your Name] or [Company].",
  "Follow the candidate's instructions for tone, length and structure.",
].join(" ");

async function getApiKey(draft: Pick<OutreachDraft, "provider" | "credentialId" | "userId">) {
  const type = draft.provider === "gemini" ? "GEMINI" : "GROQ";
  const key = draft.credentialId
    ? await getCredentialValue(draft.credentialId, draft.userId, type)
    : draft.provider === "gemini" ? process.env.GOOGLE_GENERATIVE_AI_API_KEY : process.env.GROQ_API_KEY;
  if (!key) throw new NonRetriableError(draft.credentialId ? "The chosen AI credential no longer exists." : `No ${draft.provider} key is configured. Choose a saved credential.`);
  return key;
}

/** One task per job and HR address, so a single failure never stops the rest. */
export const processOutreach = inngest.createFunction(
  { id: "process-job-outreach", name: "Job campaign: write or send one email", triggers: { event: "campaign/outreach.process" }, concurrency: { limit: 1, key: "event.data.userId" }, retries: 2 },
  async ({ event, step, runId }) => {
    const data = event.data as EventData;
    const drafts = await getOutreachCollection();
    const setDraft = (changes: Partial<OutreachDraft>) =>
      drafts.updateOne({ _id: data.id, userId: data.userId }, { $set: { ...changes, updatedAt: new Date() } });

    try {
      // A banned account's queued emails are neither written nor sent.
      if (await step.run("check-account", () => isBanned(data.userId))) {
        throw new NonRetriableError("This account is banned, so its campaign emails are not sent.");
      }
      const draft = await step.run("load-draft", () => drafts.findOne({ _id: data.id, userId: data.userId }));
      if (!draft) throw new NonRetriableError("This outreach task no longer exists.");
      if (draft.status === "sent") return { id: data.id, status: "sent" };

      // Each task is one entry in the execution history.
      const reuse = Boolean(data.reuseDraft && draft.subject && draft.body);
      const executionId = await step.run("history-start", () => startExecution({
        runId,
        userId: data.userId,
        source: "campaign",
        title: `${draft.jobTitle} at ${draft.company}`,
        triggerType: "CAMPAIGN",
        triggerData: {
          job: draft.jobTitle,
          company: draft.company,
          jobLink: draft.jobUrl,
          recipient: draft.contactEmail,
          task: data.mode === "send" ? "Write and send" : "Write a draft",
          model: `${draft.provider} · ${draft.model}`,
        },
        plan: [
          ...(reuse ? [] : [{ id: "write-email", type: "CAMPAIGN_WRITE", label: nodeLabel("CAMPAIGN_WRITE") }]),
          ...(data.mode === "send" ? [{ id: "send-email", type: "CAMPAIGN_SEND", label: nodeLabel("CAMPAIGN_SEND") }] : []),
        ],
      }));

      if (data.mode === "send") {
        // Another task may have reached this address since it was queued.
        const alreadySent = await step.run("check-address", async () => Boolean(await drafts.findOne({
          userId: data.userId, contactEmail: draft.contactEmail, status: "sent", _id: { $ne: data.id },
        })));
        if (alreadySent) throw new NonRetriableError(`${draft.contactEmail} was already emailed for another job.`);
      }

      if (!reuse) {
        await step.run("history-write-start", () => startStep(executionId, {
          nodeId: "write-email",
          nodeType: "CAMPAIGN_WRITE",
          label: nodeLabel("CAMPAIGN_WRITE"),
          position: 0,
          settings: { provider: draft.provider, model: draft.model },
        }));
      }
      const email = reuse
        ? { subject: draft.subject!, body: draft.body! }
        : await step.run("write-email", async () => {
          const db = await getMongoDatabase();
          const job = await db.collection("matched_jobs").findOne({ _id: new ObjectId(draft.jobId), userId: data.userId });
          if (!job) throw new NonRetriableError("The job was removed.");
          const resume = await prisma.resumeAsset.findUnique({ where: { userId: data.userId }, select: { content: true } });
          // A resume that cannot be read still gets an email, just a more general one.
          const resumeText = resume ? await extractResumeText(resume.content).catch((error) => {
            console.error("Could not read the resume PDF", error);
            return "";
          }) : "";

          const profile = await getCampaignProfile(data.userId);
          if (!profile.name) throw new NonRetriableError("Add your name in Your details before writing emails.");

          const apiKey = await getApiKey(draft);
          const model = (draft.provider === "gemini" ? createGoogleGenerativeAI({ apiKey })(draft.model) : createGroq({ apiKey })(draft.model)) as unknown as LanguageModel;
          // Structured output returns a checked subject and body instead of free text to parse.
          const { output } = await generateText({
            model,
            system: SYSTEM_PROMPT,
            output: Output.object({ schema: z.object({ subject: z.string().min(3), body: z.string().min(40) }) }),
            prompt: JSON.stringify({
              instructions: profile.instructions || defaultInstructions(profile),
              candidate: { name: profile.name },
              job: { title: job.title, company: job.company, location: job.location, description: String(job.description ?? "").slice(0, 4000) || "Not available" },
              recipient: draft.contactEmail,
              resume: resumeText || "Not available. Keep the email general and do not invent experience.",
            }),
          });
          return { subject: output.subject.trim(), body: `${cleanEmailBody(output.body)}

${buildSignature(profile)}` };
        });

      if (!reuse) {
        await step.run("history-write-end", () => finishStep(executionId, "write-email", {
          status: "success",
          report: { input: { job: draft.jobTitle, company: draft.company, recipient: draft.contactEmail, model: draft.model } },
          output: email,
        }));
      }

      // Status writes are steps, so replays never move a finished task back.
      await step.run("save-draft", () => setDraft({ ...email, status: data.mode === "send" ? "sending" : "drafted", error: "" }));
      if (data.mode === "prepare") {
        await step.run("history-finish", () => finishExecution(runId, { status: ExecutionStatus.SUCCESS }));
        return { id: data.id, status: "drafted" };
      }

      const attachmentLabel = draft.attachment?.type === "file" ? [draft.attachment.fileName] : draft.attachment?.type === "none" ? [] : ["Resume"];
      await step.run("history-send-start", () => startStep(executionId, {
        nodeId: "send-email",
        nodeType: "CAMPAIGN_SEND",
        label: nodeLabel("CAMPAIGN_SEND"),
        position: 1,
        email: { to: draft.contactEmail, subject: email.subject, body: email.body, attachments: attachmentLabel },
      }));

      const sent = await step.run("send-email", async () => {
        // The campaign resume unless the user picked another file, or none, for this draft.
        const choice = draft.attachment ?? { type: "resume" };
        let attachments: Attachment[] = [];
        if (choice.type === "file") {
          attachments = await getUploadedFiles(data.userId, [choice.fileId]).catch((error) => { throw new NonRetriableError(error.message); });
        } else if (choice.type === "resume") {
          const resume = await prisma.resumeAsset.findUnique({ where: { userId: data.userId } });
          if (!resume) throw new NonRetriableError("Upload your resume before sending.");
          attachments = [{ fileName: resume.fileName, mimeType: resume.mimeType, content: new Uint8Array(resume.content) }];
        }
        const result = await sendGmailMessage(data.userId, draft.contactEmail, email.subject, email.body, attachments);
        return { ...result, attachments: attachments.map((file) => file.fileName) };
      });
      await step.run("mark-sent", async () => {
        await setDraft({ status: "sent", gmailMessageId: sent.messageId });
        await markJobMailSent(data.userId, draft.jobId, new Date());
      });
      await step.run("history-send-end", () => finishStep(executionId, "send-email", {
        status: "success",
        report: { email: { to: draft.contactEmail, subject: email.subject, body: email.body, attachments: sent.attachments, messageId: sent.messageId, threadId: sent.threadId } },
        output: { messageId: sent.messageId, threadId: sent.threadId },
      }));
      await step.run("history-finish", () => finishExecution(runId, { status: ExecutionStatus.SUCCESS }));
      return { id: data.id, status: "sent" };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Outreach failed";
      await setDraft({ status: "failed", error: message });
      await step.run("history-failed", () => finishExecution(runId, { status: ExecutionStatus.FAILED, error: message }));
      throw error;
    }
  },
);
