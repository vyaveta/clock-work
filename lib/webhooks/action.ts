// src/lib/webhooks/actions.ts
"use server";

import { ownsWorkflow } from "@/features/executions/server/node-access";
import { signWorkflowId } from "./signature";

const FEATURES = ["google-forms", "google-sheets", "stripe"] as const;

/**
 * The address a Google Form, Google Sheet or Stripe sends its events to, or null unless the
 * workflow is saved and belongs to the signed-in user. A server action is a public endpoint, and the
 * signature in this address is the only thing protecting the trigger, so it is never made for a
 * workflow that isn't the caller's. Signed out, someone else's and missing all get the same null.
 */
export async function getSignedWebhookUrl({
  workflowId,
  feature,
}: {
  workflowId: string;
  feature: (typeof FEATURES)[number];
}): Promise<string | null> {
  // Server actions can be called directly, with any arguments.
  if (!FEATURES.includes(feature)) return null;
  if (!(await ownsWorkflow(workflowId))) return null;

  const baseURL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const sig = signWorkflowId(workflowId);

  return `${baseURL}/api/webhooks/${feature}?workflowId=${encodeURIComponent(workflowId)}&sig=${sig}`;
}
