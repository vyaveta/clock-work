import "server-only";
import prisma from "@/lib/db";
import { NotificationType } from "@/lib/generated/prisma/enums";
import { attemptTwilio, loadTwilio } from "@/features/chat/server/twilio";
import { normalizeSmsNumber } from "@/features/chat/sms";
import { notifyJobSearchComputer } from "@/features/notifications/server/service";

/** Where to text, when the step's owner asked for a text as well as the notification. */
export type SmsAlert = { credentialId: string; to: string };

/** The text a step asks for, or nothing when it asks for none or its settings are incomplete. */
export function smsAlertOf(data: { smsAlert?: boolean; smsCredentialId?: string; smsTo?: string }): SmsAlert | undefined {
  const to = data.smsAlert ? normalizeSmsNumber(data.smsTo ?? "") : null;
  return to && data.smsCredentialId ? { credentialId: data.smsCredentialId, to } : undefined;
}

export type ComputerAlert = {
  workflowId: string;
  nodeId: string;
  executionId?: string | null;
  /** "waiting": the run is waiting for the computer. "skipped": it went on without it. */
  stage: "waiting" | "skipped";
  hours: number;
  sms?: SmsAlert;
};

const detail = (stage: ComputerAlert["stage"], hours: number) => stage === "waiting"
  ? `A job search is waiting and runs when your computer is back. It waits up to ${hours} hours.`
  : "A job search went ahead without the job boards that are searched on your computer.";

/**
 * Tells the workflow's owner that their computer is off. Returns why a text that was asked for did not go, for the
 * run's result. It never fails the run.
 */
export async function alertComputerOff({ workflowId, nodeId, executionId, stage, hours, sms }: ComputerAlert): Promise<string> {
  try {
    const workflow = await prisma.workFlow.findUnique({ where: { id: workflowId }, select: { userId: true, name: true } });
    if (!workflow) return "";
    // One text until the last alert about this workflow is read, however many runs find the computer off.
    // If that can't be looked up, the text still goes.
    const unread = await prisma.notification.findFirst({
      where: { userId: workflow.userId, workflowId, type: NotificationType.JOB_SEARCH_WAITING, readAt: null },
      select: { id: true },
    }).catch(() => null);
    await notifyJobSearchComputer({
      userId: workflow.userId,
      workflowId,
      workflowName: workflow.name,
      executionId: executionId ?? null,
      runKey: `${executionId ?? new Date().toISOString().slice(0, 10)}:${nodeId}:${stage}`,
      detail: detail(stage, hours),
    });
    if (!sms || unread) return "";

    const login = await loadTwilio(workflowId, sms.credentialId);
    const text = stage === "waiting"
      ? `Clock Work: your computer is off. "${workflow.name}" is waiting for it, for up to ${hours} hours.`
      : `Clock Work: your computer is off. "${workflow.name}" ran without the job boards that are searched on it.`;
    const sent = await attemptTwilio(login, { to: sms.to, text });
    return sent.ok ? "" : `The text could not be sent: ${sent.message}`;
  } catch (error) {
    console.error("Job search: could not send an alert", error);
    return sms ? `The text could not be sent: ${error instanceof Error ? error.message : "unknown error"}` : "";
  }
}
