"use client";

import { memo, useState } from "react";
import { useReactFlow, type NodeProps } from "@xyflow/react";

import { BaseTriggerNode } from "@/features/triggers/base-trigger-node";
import { useNodeStatus } from "@/features/executions/hooks/use-node-status";
import { getGoogleSheetsRealtimeToken } from "@/features/executions/components/google-sheets/actions";
import { googleSheetsChannel } from "@/inngest/channels/google-sheets";
import { GoogleSheetsTriggerDialog } from "./dialog";
import { toSheetTriggerConfig } from "./rows";

export const GoogleSheetsTriggerNode = memo((props: NodeProps) => {
    const [open, setOpen] = useState(false);
    const { setNodes } = useReactFlow();
    const config = toSheetTriggerConfig(props.data);
    const { status } = useNodeStatus({
        nodeId: props.id,
        refreshToken: () => getGoogleSheetsRealtimeToken(props.id),
        channel: googleSheetsChannel({ name: props.id }),
    });

    return (
        <>
            <GoogleSheetsTriggerDialog
                open={open}
                onOpenChange={setOpen}
                value={config}
                onSave={(next) => setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...next } } : node))}
            />
            <BaseTriggerNode
                {...props}
                Icon="/logos/googlesheets.webp"
                name="Google Sheets trigger"
                description={!config.spreadsheet ? "Double-click to set up" : config.event === "new_row" ? `New row in ${config.sheetName}` : `"${config.watchColumn}" changes in ${config.sheetName}`}
                status={status}
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    );
});

GoogleSheetsTriggerNode.displayName = "GoogleSheetsTriggerNode";
