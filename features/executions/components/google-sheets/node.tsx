"use client";

import { memo, useMemo, useState } from "react";
import { useReactFlow, type Node, type NodeProps } from "@xyflow/react";

import { BaseExecutionNode } from "@/features/executions/components/base-execution-node";
import { getUpstreamVariables } from "@/lib/workflow-variables";
import { googleSheetsChannel } from "@/inngest/channels/google-sheets";
import { getGoogleSheetsRealtimeToken } from "./actions";
import { GoogleSheetsDialog, OPERATIONS, type GoogleSheetsForm } from "./dialog";

export const GoogleSheetsNode = memo((props: NodeProps<Node<Partial<GoogleSheetsForm>>>) => {
    const { setNodes, getNodes, getEdges } = useReactFlow();
    const [open, setOpen] = useState(false);
    const variables = useMemo(() => getUpstreamVariables(props.id, getNodes(), getEdges()), [open, props.id]); // eslint-disable-line react-hooks/exhaustive-deps
    const submit = (values: GoogleSheetsForm) =>
        setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...values } } : node));
    const { operation, sheetName } = props.data;

    return (
        <>
            <GoogleSheetsDialog open={open} onOpenChange={setOpen} onSubmit={submit} defaultValues={props.data} availableVariables={variables} />
            <BaseExecutionNode
                {...props}
                name="Google Sheets"
                description={operation && props.data.spreadsheet ? `${OPERATIONS[operation]} · ${sheetName}` : "Double-click to set up"}
                Icon="/logos/googlesheets.webp"
                refreshStatusToken={() => getGoogleSheetsRealtimeToken(props.id)}
                statusChannel={googleSheetsChannel({ name: props.id })}
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    );
});
GoogleSheetsNode.displayName = "GoogleSheetsNode";
