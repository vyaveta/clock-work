"use server";

import { getClientSubscriptionToken } from "inngest/react";
import { inngest } from "@/inngest/client";
import { githubTriggerChannel } from "@/inngest/channels/github-trigger";
import { ownsNode } from "@/features/executions/server/node-access";
import { signNodeId } from "@/lib/webhooks/signature";

/** Where the trigger's address lives under the app's address. The rest is the node's id and its signature. */
const GITHUB_WEBHOOK_PATH = "/api/webhooks/github";

/** A token to follow this node's live status, or null unless it's a saved node in one of the signed-in user's workflows. */
export async function getGithubRealtimeToken(nodeId: string) {
  if (!(await ownsNode(nodeId))) return null;
  return getClientSubscriptionToken(inngest, { channel: githubTriggerChannel({ name: nodeId }), topics: ["status"] });
}

/**
 * The address to paste into GitHub's webhook settings, or null unless it's a saved node in one of the
 * signed-in user's workflows. The signature in it is the only thing protecting the trigger, so it is never
 * made for a node that isn't the user's.
 */
export async function getGithubWebhookUrl(nodeId: string): Promise<string | null> {
  if (!(await ownsNode(nodeId))) return null;
  const base = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");
  return `${base}${GITHUB_WEBHOOK_PATH}/${encodeURIComponent(nodeId)}/${signNodeId(nodeId)}`;
}
