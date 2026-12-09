"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { WORKFLOW_SAVED_EVENT } from "@/features/editor/lib/workflow-saved";
import { getSignedWebhookUrl } from "./action";

type Feature = Parameters<typeof getSignedWebhookUrl>[0]["feature"];

/**
 * The address a Google Form, Google Sheet or Stripe sends its events to, made on the server.
 * undefined: still asking. null: the server made none, because it only does for the signed-in
 * owner of a saved workflow. A workflow that isn't saved yet gets one after the next save, so
 * this asks again after every save (the same way the Webhook trigger's dialog does).
 */
export function useSignedWebhookUrl({
  workflowId,
  feature,
  open,
}: {
  workflowId: string | undefined;
  feature: Feature;
  open: boolean;
}): string | null | undefined {
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  const [saves, setSaves] = useState(0);

  useEffect(() => {
    const onSaved = () => setSaves((count) => count + 1);
    window.addEventListener(WORKFLOW_SAVED_EVENT, onSaved);
    return () => window.removeEventListener(WORKFLOW_SAVED_EVENT, onSaved);
  }, []);

  useEffect(() => {
    if (!open || !workflowId) return;
    let current = true;
    getSignedWebhookUrl({ workflowId, feature })
      .then((next) => current && setUrl(next))
      .catch(() => {
        if (!current) return;
        setUrl(null);
        toast.error("Could not make the webhook address");
      });
    return () => {
      current = false;
    };
  }, [open, workflowId, feature, saves]);

  // Each opening asks afresh, so an address from an earlier look is never shown.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setUrl(undefined);
  }

  return workflowId ? url : null;
}
