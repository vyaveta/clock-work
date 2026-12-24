import type { NodeExecutor } from "@/features/executions/types";
import { NonRetriableError } from "inngest";
import Handlebars from "handlebars";
import { httpRequestChannel } from "@/inngest/channels/http-request";
import { inngest } from "@/inngest/client";
import prisma from "@/lib/db";
import { getUploadedFiles, MAX_ATTACHMENTS_BYTES, type Attachment } from "@/features/files/server/store";
import { checkWorkflowSend, recordWorkflowSend } from "@/features/campaigns/server/send-guard";

type GmailSendData = {
  variableName?: string; to?: string; subject?: string; body?: string;
  /** Attach the resume uploaded on the Job Search Campaign page. */
  attachResume?: boolean;
  /** Files uploaded in the node settings. */
  attachments?: { id: string; name: string }[];
};

/** The email this one answers, so mail apps show them together. */
export type InReplyTo = {
  /** Its conversation in the sender's Gmail. */
  threadId: string;
  /** Its Message-ID header, angle brackets included. */
  messageId: string;
};

/** RFC 822 message: plain text, plus a multipart wrapper when there are attachments. */
export function buildMimeMessage(to: string, subject: string, body: string, attachments: Attachment[] = [], inReplyTo?: InReplyTo) {
  const encodedSubject = Buffer.from(subject.replace(/[\r\n]/g, " "), "utf8").toString("base64");
  const headers = [
    `To: ${to}`,
    `Subject: =?UTF-8?B?${encodedSubject}?=`,
    ...(inReplyTo ? [`In-Reply-To: ${inReplyTo.messageId}`, `References: ${inReplyTo.messageId}`] : []),
    "MIME-Version: 1.0",
  ];
  const textPart = ["Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: 8bit", "", body];
  if (attachments.length) {
    const boundary = "clockwork-" + crypto.randomUUID();
    const fileParts = attachments.flatMap((file) => {
      // Non-ASCII names are encoded so every mail client shows them correctly.
      const name = `=?UTF-8?B?${Buffer.from(file.fileName.replace(/[\r\n"]/g, "_"), "utf8").toString("base64")}?=`;
      return [
        `--${boundary}`,
        `Content-Type: ${file.mimeType}; name="${name}"`,
        `Content-Disposition: attachment; filename="${name}"`,
        "Content-Transfer-Encoding: base64",
        "",
        Buffer.from(file.content).toString("base64").replace(/.{1,76}/g, "$&\r\n"),
      ];
    });
    return [...headers, `Content-Type: multipart/mixed; boundary="${boundary}"`, "", `--${boundary}`, ...textPart, ...fileParts, `--${boundary}--`].join("\r\n");
  } else {
    return [...headers, ...textPart].join("\r\n");
  }
}

/**
 * Sends an email from the person's Gmail. With `inReplyTo` it goes into that conversation, for which Gmail also wants
 * the subject to stay the same (apart from "Re:").
 */
export async function sendGmailMessage(userId: string, to: string, subject: string, body: string, attachments: Attachment[] = [], inReplyTo?: InReplyTo) {
  const totalBytes = attachments.reduce((total, file) => total + file.content.byteLength, 0);
  if (totalBytes > MAX_ATTACHMENTS_BYTES) throw new NonRetriableError("Attachments are too large for Gmail. Keep them under 18 MB in total.");

  const account = await prisma.account.findFirst({
    where: {
      userId,
      providerId: "google",
      scope: { contains: "https://www.googleapis.com/auth/gmail.send" },
      refreshToken: { not: null },
    },
    // The one connected last, which is also where the campaign looks for answers (see replyMailbox in reply-watch.ts).
    orderBy: { updatedAt: "desc" },
  });
  if (!account?.refreshToken) throw new NonRetriableError("Connect a Google account with Gmail send access before running this node.");

  let accessToken = account.accessToken;
  if (!accessToken || !account.accessTokenExpiresAt || account.accessTokenExpiresAt <= new Date()) {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    if (!clientId || !clientSecret) throw new NonRetriableError("Google OAuth credentials are not configured.");
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: account.refreshToken, grant_type: "refresh_token" }),
    });
    const tokenData = await tokenResponse.json() as { access_token?: string; expires_in?: number; error_description?: string };
    if (!tokenResponse.ok || !tokenData.access_token) throw new NonRetriableError(tokenData.error_description || "Could not refresh the Google access token. Reconnect Gmail.");
    accessToken = tokenData.access_token;
    await prisma.account.update({
      where: { id: account.id },
      data: { accessToken, accessTokenExpiresAt: new Date(Date.now() + (tokenData.expires_in ?? 3600) * 1000) },
    });
  }

  const mime = buildMimeMessage(to, subject, body, attachments, inReplyTo);
  // Naming the conversation takes a second part, next to the message itself.
  const boundary = "clockwork-upload-" + crypto.randomUUID();
  const upload = inReplyTo
    ? {
      type: "multipart",
      contentType: `multipart/related; boundary="${boundary}"`,
      body: [
        `--${boundary}`, "Content-Type: application/json; charset=UTF-8", "", JSON.stringify({ threadId: inReplyTo.threadId }),
        `--${boundary}`, "Content-Type: message/rfc822", "", mime,
        `--${boundary}--`, "",
      ].join("\r\n"),
    }
    : { type: "media", contentType: "message/rfc822", body: mime };
  // The upload endpoint accepts messages up to 35 MB; the JSON one is far smaller.
  const response = await fetch(`https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=${upload.type}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": upload.contentType },
    body: upload.body,
  });
  const result = await response.json() as { id?: string; threadId?: string; error?: { message?: string } };
  if (response.status === 403 && /insufficient.*scope/i.test(result.error?.message ?? "")) {
    throw new NonRetriableError("Google has not given permission to send email. Open this Gmail node, press Reconnect Google, and tick every permission box.");
  }
  if (!response.ok || !result.id) throw new NonRetriableError(result.error?.message || `Gmail send failed (${response.status}).`);
  return { messageId: result.id, threadId: result.threadId, to, sent: true };
}

export const gmailSendExecutor: NodeExecutor<GmailSendData> = async (params) => {
  const { nodeId, step } = params;
  // The node listens on this channel by default.
  const channel = httpRequestChannel({ name: nodeId });
  await step.realtime.publish(`status-loading-${nodeId}`, channel.status, { nodeId, status: "loading" });
  try {
    const result = await sendFromNode(params);
    await step.realtime.publish(`status-success-${nodeId}`, channel.status, { nodeId, status: "success" });
    return result;
  } catch (error) {
    await inngest.realtime.publish(channel.status, { nodeId, status: "error", error: error instanceof Error ? error.message : "Unable to send the email" });
    throw error;
  }
};

const sendFromNode = async ({ data, nodeId, workflowId, context, step, report }: Parameters<NodeExecutor<GmailSendData>>[0]) => {
  if (!data.variableName || !data.to || !data.subject || !data.body) {
    throw new NonRetriableError("Gmail node requires a variable name, recipient, subject, and message body.");
  }
  const workflow = await step.run(`gmail-owner-${nodeId}`, () =>
    prisma.workFlow.findUnique({ where: { id: workflowId }, select: { userId: true } }),
  );
  if (!workflow) throw new NonRetriableError("Workflow was not found.");
  const to = Handlebars.compile(data.to)(context).trim();
  const subject = Handlebars.compile(data.subject, { noEscape: true })(context);
  const body = Handlebars.compile(data.body, { noEscape: true })(context);
  if (!to || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to)) {
    throw new NonRetriableError("Enter one valid recipient email address.");
  }
  // Recorded before sending, so a failed send still shows what was attempted.
  const plannedAttachments = [...(data.attachResume ? ["Resume"] : []), ...(data.attachments ?? []).map((file) => file.name)];
  report?.({ email: { to, subject, body, attachments: plannedAttachments } });
  const sent = await step.run(`gmail-send-${nodeId}`, async () => {
    // The campaign's sending rules, checked in the step that sends. See "Job emails" in README.md.
    const rules = await checkWorkflowSend(workflow.userId, to);
    if (rules.block) throw new NonRetriableError(`Not sent to ${to}. ${rules.block}`);
    // Files are loaded inside the step so their bytes never end up in step output.
    const attachments: Attachment[] = [];
    if (data.attachResume) {
      const resume = await prisma.resumeAsset.findUnique({ where: { userId: workflow.userId } });
      if (!resume) throw new NonRetriableError("Attach resume is on, but no resume is uploaded. Upload one on the Job Search Campaign page.");
      attachments.push({ fileName: resume.fileName, mimeType: resume.mimeType, content: new Uint8Array(resume.content) });
    }
    const fileIds = (data.attachments ?? []).map((file) => file.id);
    attachments.push(...await getUploadedFiles(workflow.userId, fileIds).catch((error) => { throw new NonRetriableError(error.message); }));
    const result = await sendGmailMessage(workflow.userId, to, subject, body, attachments);
    // The message has gone, so a failure to note it must not fail the step and send it again.
    if (rules.contact) await recordWorkflowSend(workflow.userId, { email: to, company: rules.contact.company })
      .catch((error) => console.error("Could not note the job email", error));
    return { ...result, attachments: attachments.map((file) => file.fileName) };
  });
  report?.({ email: { to, subject, body, attachments: sent.attachments, messageId: sent.messageId, threadId: sent.threadId } });
  return { ...context, [data.variableName]: sent };
};
