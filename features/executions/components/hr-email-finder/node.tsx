"use client";

import { memo, useCallback, useMemo, useState } from "react";
import { useReactFlow, type Edge, type Node, type NodeProps } from "@xyflow/react";
import { MailSearch } from "lucide-react";
import { toast } from "sonner";
import { BaseExecutionNode } from "@/features/executions/components/base-execution-node";
import { spreadsheetId } from "@/features/google/components/sheet-picker";
import { NodeType } from "@/lib/generated/prisma/enums";
import { toStorageSettings, type StorageSettings } from "../job-scraper/storage-fields";
import { HrEmailFinderDialog, type HrEmailFinderForm } from "./dialog";

type HrEmailFinderNodeData = Partial<HrEmailFinderForm>;
type HrEmailFinderNodeType = Node<HrEmailFinderNodeData>;

/** Where the Job search step feeding this one saves listings: the one connected before it, or the only one. */
function findJobSearchStorage(nodes: Node[], edges: Edge[], id: string): StorageSettings | undefined {
  const jobSearches = nodes.filter((node) => node.type === NodeType.JOB_SCRAPER);
  const before = new Set<string>();
  const pending = [id];
  for (let current = pending.pop(); current !== undefined; current = pending.pop()) {
    for (const edge of edges) {
      if (edge.target !== current || before.has(edge.source)) continue;
      before.add(edge.source);
      pending.push(edge.source);
    }
  }
  const source = jobSearches.find((node) => before.has(node.id)) ?? (jobSearches.length === 1 ? jobSearches[0] : undefined);
  if (!source) return undefined;
  const storage = toStorageSettings(source.data as Partial<StorageSettings>);
  // A Job search step without a spreadsheet yet is not set up.
  return storage.storage === "sheets" && !spreadsheetId(storage.spreadsheet) ? undefined : storage;
}

export const HrEmailFinderNode = memo((props: NodeProps<HrEmailFinderNodeType>) => {
  const [open, setOpen] = useState(false);
  const [jobSearchStorage, setJobSearchStorage] = useState<StorageSettings>();
  const { setNodes, getNodes, getEdges } = useReactFlow();
  const data = props.data;
  const defaults = useMemo(() => data, [data]);
  const description = `${data.maxJobs ?? 25} jobs a run · from ${data.storage === "sheets" ? data.sheetName || "Google Sheets" : "Clock Work"}`;

  // Read when the settings open, so the canvas does not re-render this node on every change elsewhere.
  const openSettings = () => {
    setJobSearchStorage(findJobSearchStorage(getNodes(), getEdges(), props.id));
    setOpen(true);
  };
  const handleSubmit = (values: HrEmailFinderForm) => {
    setNodes((nodes) => nodes.map((node) => node.id === props.id
      ? { ...node, data: { ...node.data, ...values } }
      : node));
  };
  const handleExecutionError = useCallback((message: string) => {
    toast.error(message.startsWith("MongoDB") ? message : `HR email search failed: ${message}`);
  }, []);

  return <>
    <HrEmailFinderDialog open={open} onOpenChange={setOpen} onSubmit={handleSubmit} defaultValues={defaults} jobSearchStorage={jobSearchStorage} />
    <BaseExecutionNode {...props} name="Find HR emails" description={description} Icon={MailSearch} onSettings={openSettings} onDoubleClick={openSettings} onExecutionError={handleExecutionError} />
  </>;
});

HrEmailFinderNode.displayName = "HrEmailFinderNode";
