"use client";

import { useEffect, useState } from "react";
import { useRealtime, type ClientSubscriptionToken, type UseRealtimeRunStatus } from "inngest/react";
import { NodeStatus } from "@/components/react-flow/node-status-indicator";
import { useCanvasPreview } from "@/components/react-flow/canvas-preview";
import { WORKFLOW_SAVED_EVENT } from "@/features/editor/lib/workflow-saved";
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

/** Fired on `window` when the editor's latest run turns out to be cancelled, e.g. stopped with "Stop run". */
export const RUN_CANCELLED_EVENT = "clockwork:run-cancelled";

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
  /** Asks the server for a token to follow this node; null when it turns the request down (see ownsNode). */
  refreshToken: () => Promise<ClientSubscriptionToken | null>;
  channel?: SupportedChannel;
}

/** A status message as the node's executor publishes it. */
type StatusMessage = {
  topic?: string;
  data?: { nodeId?: string; status?: "loading" | "success" | "error"; error?: string };
};

/** What the node shows for the last status it reported, given how its run is going. */
function toNodeStatus(reported: StatusMessage | undefined, runStatus: UseRealtimeRunStatus): NodeStatus {
  switch (reported?.data?.status) {
    // Still loading when the run ended: the node didn't get to report, so the run's outcome stands in.
    case "loading":
      if (runStatus === "completed") return "success";
      if (runStatus === "failed" || runStatus === "cancelled") return "error";
      return "loading";
    case "success":
      return "success";
    case "error":
      return "error";
    default:
      return "initial";
  }
}

export function useNodeStatus({
  nodeId,
  refreshToken,
  channel: channelProp,
}: UseNodeStatusOptions) {
  // A read-only canvas shows someone else's workflow, which has no runs to follow here.
  const preview = useCanvasPreview();

  // The server gives tokens only for saved nodes, so a node added since the last save is turned
  // down. It then waits for the next save instead of asking again every few seconds.
  const [saves, setSaves] = useState(0);
  const [refusedAt, setRefusedAt] = useState<number | null>(null);
  useEffect(() => {
    const onSaved = () => setSaves((count) => count + 1);
    window.addEventListener(WORKFLOW_SAVED_EVENT, onSaved);
    return () => window.removeEventListener(WORKFLOW_SAVED_EVENT, onSaved);
  }, []);

  const channel = channelProp ?? httpRequestChannel({ name: nodeId });

  const { messages, connectionStatus, runStatus } = useRealtime({
    channel,
    topics: ["status"] as const,
    token: async () => {
      const token = await refreshToken();
      if (token) return token;
      // `saves` is from before the request: if a save landed meanwhile, this answer may be out of
      // date, and as the counts then differ useRealtime simply asks again.
      setRefusedAt(saves);
      throw new Error("This step's live status starts once the workflow is saved");
    },
    enabled: !preview && refusedAt !== saves,
    // Node status subscriptions outlive an individual workflow run.
    autoCloseOnTerminal: false,
    // Keep receiving terminal updates while the user switches tabs.
    pauseOnHidden: false,
  });

  // Every channel is the node's own; matching the node id as well keeps any stray message out.
  const latest = (() => {
    for (let index = messages.all.length - 1; index >= 0; index--) {
      const message = messages.all[index] as StatusMessage;
      if (message.topic === "status" && message.data?.nodeId === nodeId) return message;
    }
    return undefined;
  })();

  useEffect(() => {
    if (latest) window.dispatchEvent(new CustomEvent(NODE_STATUS_EVENT, { detail: { nodeId } }));
  }, [latest, nodeId]);

  // A cancelled run's step never reports how it ended, so its spinner would turn until the next run.
  const [dropped, setDropped] = useState<StatusMessage>();
  useEffect(() => {
    const drop = () => {
      if (latest?.data?.status === "loading") setDropped(latest);
    };
    window.addEventListener(RUN_CANCELLED_EVENT, drop);
    return () => window.removeEventListener(RUN_CANCELLED_EVENT, drop);
  }, [latest]);
  const shown = latest && latest === dropped ? undefined : latest;

  return {
    status: toNodeStatus(shown, runStatus),
    connectionStatus,
    // optional: expose last error for this node
    error: (() => {
      const data = shown?.data;
      if (data?.status === "error") return data.error ?? "Workflow node failed";
      if (data?.status === "loading" && runStatus === "failed") {
        return "The workflow run failed before this node reported completion";
      }
      return null;
    })(),
  };
}
