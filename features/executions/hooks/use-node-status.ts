"use client";

import { useEffect, useState } from "react";
import { useRealtime } from "inngest/react";
import { NodeStatus } from "@/components/react-flow/node-status-indicator";
import { useCanvasPreview } from "@/components/react-flow/canvas-preview";
import { httpRequestChannel } from "@/inngest/channels/http-request";
import { googleFormTriggerChannel } from "@/inngest/channels/google-form-trigger";
import { manualTriggerChannel } from "@/inngest/channels/manual-trigger";
import { schedulerTriggerChannel } from "@/inngest/channels/scheduler-trigger";
import { jobScraperChannel } from "@/inngest/channels/job-scraper";
import { geminiChannel } from "@/inngest/channels/gemini";

import { googleSheetsChannel } from "@/inngest/channels/google-sheets";

/**
 * Fired on `window` whenever a node on the canvas reports a new status, so the editor's run
 * history and console look again at once instead of waiting for their next check.
 */
export const NODE_STATUS_EVENT = "clockwork:node-status";

export type SupportedChannel =
  | ReturnType<typeof googleSheetsChannel>
  | ReturnType<typeof httpRequestChannel>
  | ReturnType<typeof googleFormTriggerChannel>
  | ReturnType<typeof manualTriggerChannel>
  | ReturnType<typeof schedulerTriggerChannel>
  | ReturnType<typeof jobScraperChannel>
  | ReturnType<typeof geminiChannel>;

interface UseNodeStatusOptions {
  nodeId: string;
  refreshToken: () => Promise<any>; // subscription token from your server
  channel?: SupportedChannel;
}

export function useNodeStatus({
  nodeId,
  refreshToken,
  channel: channelProp,
}: UseNodeStatusOptions) {
  const [status, setStatus] = useState<NodeStatus>("initial");
  // A read-only canvas shows someone else's workflow, which has no runs to follow here.
  const preview = useCanvasPreview();

  const channel = channelProp ?? httpRequestChannel({ name: nodeId });

  const { messages, connectionStatus, runStatus } = useRealtime({
    channel,
    topics: ["status"] as const,
    token: () => refreshToken(),
    enabled: !preview,
    // Node status subscriptions outlive an individual workflow run.
    autoCloseOnTerminal: false,
    // Keep receiving terminal updates while the user switches tabs.
    pauseOnHidden: false,
  });

  // Some trigger channels are shared by every node of that type (in every workflow),
  // so only the latest status addressed to this node counts.
  const latest = (() => {
    for (let index = messages.all.length - 1; index >= 0; index--) {
      const message = messages.all[index] as { topic?: string; data?: { nodeId?: string } };
      if (message.topic === "status" && message.data?.nodeId === nodeId) return message;
    }
    return undefined;
  })();

  useEffect(() => {
    if (latest) window.dispatchEvent(new CustomEvent(NODE_STATUS_EVENT, { detail: { nodeId } }));
  }, [latest, nodeId]);

  useEffect(() => {
    const relevant = latest;

    if (!relevant) return;

    //@ts-ignore
    const next = relevant?.data?.status! as "loading" | "success" | "error";

    // Map channel status → your NodeStatus type
    if (next === "loading" && runStatus === "completed") setStatus("success");
    else if (next === "loading" && (runStatus === "failed" || runStatus === "cancelled")) setStatus("error");
    else if (next === "loading") setStatus("loading");
    else if (next === "success") setStatus("success");
    else if (next === "error") setStatus("error");
  }, [messages.all, nodeId, runStatus]);

  return {
    status,
    connectionStatus,
    // optional: expose last error for this node
    error: (() => {
      const data = latest?.data as { status?: string; error?: string } | undefined;
      if (data?.status === "error") return data.error ?? "Workflow node failed";
      if (data?.status === "loading" && runStatus === "failed") {
        return "The workflow run failed before this node reported completion";
      }
      return null;
    })(),
  };
}
