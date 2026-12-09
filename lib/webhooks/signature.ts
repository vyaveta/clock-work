// src/lib/webhooks/signature.ts
import "server-only"; // blocks accidental client imports

import { createHmac, timingSafeEqual } from "crypto";

function getSecret(): string {
  const secret = process.env.GOOGLE_FORMS_WEBHOOK_SECRET;
  if (!secret) throw new Error("GOOGLE_FORMS_WEBHOOK_SECRET is not set");
  return secret;
}

export function signWorkflowId(workflowId: string): string {
  return createHmac("sha256", getSecret()).update(workflowId).digest("hex");
}

export function verifyWebhookSignature(
  workflowId: string,
  providedSig: string,
): boolean {
  if (!providedSig) return false;
  const expected = signWorkflowId(workflowId);
  try {
    return timingSafeEqual(
      Buffer.from(expected, "hex"),
      Buffer.from(providedSig, "hex"),
    );
  } catch {
    return false;
  }
}

/**
 * The secret part of a Webhook trigger's URL. It is bound to the trigger's node id, so each
 * trigger has its own address, and a copy of a workflow (new node ids) gets new ones. The prefix
 * keeps it from ever matching a workflow id's signature above.
 *
 * Whoever can ask for this can start the trigger: only ever sign for a node the signed-in user owns.
 */
export function signNodeId(nodeId: string): string {
  return createHmac("sha256", getSecret()).update(`incoming-webhook:${nodeId}`).digest("hex");
}

export function verifyNodeSignature(nodeId: string, providedSig: string): boolean {
  if (!providedSig) return false;
  const expected = signNodeId(nodeId);
  try {
    return timingSafeEqual(
      Buffer.from(expected, "hex"),
      Buffer.from(providedSig, "hex"),
    );
  } catch {
    return false;
  }
}