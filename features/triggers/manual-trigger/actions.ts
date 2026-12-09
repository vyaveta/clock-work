"use server";

import { getClientSubscriptionToken } from "inngest/react";
import { inngest } from "@/inngest/client";
import { manualTriggerChannel } from "@/inngest/channels/manual-trigger";
import { ownsNode } from "@/features/executions/server/node-access";

/** A token to follow this node's live status, or null unless it's a saved node in one of the signed-in user's workflows. */
export async function getManualTriggerRealtimeToken(nodeId: string) {
  if (!(await ownsNode(nodeId))) return null;

  const channel = manualTriggerChannel({ name: nodeId });

  return getClientSubscriptionToken(inngest, {
    channel,
    topics: ["status"],
  });
}
