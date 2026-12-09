"use server";

import { getClientSubscriptionToken } from "inngest/react";
import { inngest } from "@/inngest/client";
import { stripeTriggerChannel } from "@/inngest/channels/stripe-trigger";
import { ownsNode } from "@/features/executions/server/node-access";

/** A token to follow this node's live status, or null unless it's a saved node in one of the signed-in user's workflows. */
export async function getStripeRealtimeToken(nodeId: string) {
  if (!(await ownsNode(nodeId))) return null;

  const channel = stripeTriggerChannel({ name: nodeId });

  const token = await getClientSubscriptionToken(inngest, {
    channel,
    topics: ["status"],
  });

  return token;
}

