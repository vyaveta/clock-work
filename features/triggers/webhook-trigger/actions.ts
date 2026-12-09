"use server";

import { getClientSubscriptionToken } from "inngest/react";
import { inngest } from "@/inngest/client";
import { webhookTriggerChannel } from "@/inngest/channels/webhook-trigger";
import { ownsNode } from "@/features/executions/server/node-access";
import { signNodeId } from "@/lib/webhooks/signature";
import { WEBHOOK_PATH } from "./config";

/** A token to follow this node's live status, or null unless it's a saved node in one of the signed-in user's workflows. */
export async function getWebhookRealtimeToken(nodeId: string) {
  if (!(await ownsNode(nodeId))) return null;

  const channel = webhookTriggerChannel({ name: nodeId });

  const token = await getClientSubscriptionToken(inngest, {
    channel,
    topics: ["status"],
  });

  return token;
}

/**
 * The address that starts this trigger, or null unless it's a saved node in one of the signed-in
 * user's workflows. The ownership check is what keeps the address secret: the signature in it is
 * the only thing protecting the trigger, so it is never made for a node that isn't the user's.
 */
export async function getWebhookUrl(nodeId: string): Promise<string | null> {
  if (!(await ownsNode(nodeId))) return null;
  const base = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");
  return `${base}${WEBHOOK_PATH}/${encodeURIComponent(nodeId)}/${signNodeId(nodeId)}`;
}
