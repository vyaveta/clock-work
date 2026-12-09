"use server";

import { getClientSubscriptionToken } from "inngest/react";
import { inngest } from "@/inngest/client";
import { schedulerTriggerChannel } from "@/inngest/channels/scheduler-trigger";
import { ownsNode } from "@/features/executions/server/node-access";

/** A token to follow this node's live status, or null unless it's a saved node in one of the signed-in user's workflows. */
export async function getSchedulerRealtimeToken(nodeId: string) {
  if (!(await ownsNode(nodeId))) return null;

  return getClientSubscriptionToken(inngest, {
    channel: schedulerTriggerChannel({ name: nodeId }),
    topics: ["status"],
  });
}
