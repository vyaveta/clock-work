// app/actions/realtime.ts  (or wherever you keep server actions)
"use server";

import { getClientSubscriptionToken } from "inngest/react";
import { inngest } from "@/inngest/client";
import { httpRequestChannel } from "@/inngest/channels/http-request";
import { ownsNode } from "@/features/executions/server/node-access";

/**
 * A token to follow this node's live status on the default node channel (most steps, see
 * withNodeStatus), or null unless it's a saved node in one of the signed-in user's workflows.
 */
export async function getNodeRealtimeToken(nodeId: string) {
  if (!(await ownsNode(nodeId))) return null;

  const channel = httpRequestChannel({ name: nodeId });

  const token = await getClientSubscriptionToken(inngest, {
    channel,
    topics: ["status"],
  });

  return token;
} 
