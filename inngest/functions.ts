import { NonRetriableError } from "inngest";
import { inngest } from "./client";
import prisma from "@/lib/db";
import { topologicalSort } from "./utils";
import { NodeType } from "@/lib/generated/prisma/enums";
import { getExecutor } from "@/features/executions/lib/executor-registry";
import { httpRequestChannel } from "./channels/http-request";
import { ERROR_OUTPUT } from "@/lib/workflow-variables";
import { contextChanges, finishExecution, finishStep, startExecution, startStep, type NodeReport } from "@/features/executions/server/history";
import { nodeLabel } from "@/features/executions/node-labels";
import { ExecutionStatus } from "@/lib/generated/prisma/enums";

export const executeWorkflow = inngest.createFunction(
    {
        id: "execute-workflow",
        name: "Run workflow",
        triggers: {event: "workflow/execute"},
        // A failed step is retried once, then its "on error" path runs. The default of 4
        // retries with growing waits held fallbacks back for many minutes.
        retries: 1,
},
    async ({event,step,runId}) => {

        const workflowId = event.data.workflowId

        if(!workflowId) throw new NonRetriableError("workflowId is required")

        const { triggerNodeId, userId, workflowName, nodes: sortedNodes, connections } = await step.run("prepare-workflow", async () => {

            const workflow = await prisma.workFlow.findUniqueOrThrow({
                where: {
                    id: workflowId
                },
                include: {
                    nodes: true,
                    connections: true,
                    user: { select: { banned: true } },
                }
            })
            // Every trigger (schedule, sheet, RSS, webhook, manual) starts runs here.
            if (workflow.user.banned) {
                throw new NonRetriableError("This workflow's owner is banned, so it doesn't run.")
            }

            const initialData = event.data.initialData as Record<string, unknown> | undefined
            const inferredTriggerType = initialData?.stripe
                ? NodeType.STRIPE_TRIGGER
                : initialData?.googleForm
                    ? NodeType.GOOGLE_FORM_TRIGGER
                    : undefined
            const triggerNodeId = event.data.triggerNodeId ?? workflow.nodes.find((node) =>
                inferredTriggerType ? node.type === inferredTriggerType : node.type === NodeType.MANUAL_TRIGGER,
            )?.id
            if (!triggerNodeId) {
                throw new NonRetriableError("No matching workflow trigger was found")
            }

            const triggerNode = workflow.nodes.find((node) => node.id === triggerNodeId)
            if (!triggerNode) {
                throw new NonRetriableError(`Trigger node "${triggerNodeId}" was not found`)
            }
            if (![
                NodeType.MANUAL_TRIGGER,
                NodeType.INITIAL,
                NodeType.GOOGLE_FORM_TRIGGER,
                NodeType.STRIPE_TRIGGER,
                NodeType.SCHEDULE_TRIGGER,
                NodeType.GOOGLE_SHEETS_TRIGGER,
                NodeType.RSS_TRIGGER,
                //@ts-ignore
            ].includes(triggerNode.type as NodeType)) {
                throw new NonRetriableError(`Node "${triggerNodeId}" is not a trigger`)
            }

            // Only run this trigger and nodes downstream of it. Other triggers
            // are independent entry points and must not execute for this event.
            const reachableNodeIds = new Set([triggerNodeId])
            const pendingNodeIds = [triggerNodeId]
            while (pendingNodeIds.length > 0) {
                const currentNodeId = pendingNodeIds.pop()!
                for (const connection of workflow.connections) {
                    if (connection.fromNodeId === currentNodeId && !reachableNodeIds.has(connection.toNodeId)) {
                        reachableNodeIds.add(connection.toNodeId)
                        pendingNodeIds.push(connection.toNodeId)
                    }
                }
            }

            const reachableNodes = workflow.nodes.filter((node) => reachableNodeIds.has(node.id))
            const reachableConnections = workflow.connections.filter((connection) =>
                reachableNodeIds.has(connection.fromNodeId) && reachableNodeIds.has(connection.toNodeId),
            )

            return {
                triggerNodeId,
                userId: workflow.userId,
                workflowName: workflow.name,
                nodes: topologicalSort(reachableNodes, reachableConnections),
                connections: reachableConnections.map(({ fromNodeId, toNodeId, fromOutput }) => ({ fromNodeId, toNodeId, fromOutput })),
            }

        })

        console.info("Workflow execution plan", {
            workflowId,
            nodes: sortedNodes.map((node) => ({ id: node.id, type: node.type })),
        })

        //initialize context with any initial data from the trigger
        let context: Record<string,unknown> = event.data.initialData || {}

        const triggerType = sortedNodes.find((node) => node.id === triggerNodeId)?.type
        const executionId = await step.run("history-start", () => startExecution({
            runId,
            userId,
            workflowId,
            source: "workflow",
            title: workflowName,
            triggerType,
            triggerData: event.data.initialData,
            plan: sortedNodes.map((node) => ({
                id: node.id,
                type: node.type,
                label: nodeLabel(node.type),
                // Incoming connections, so the history can say why a step didn't run (e.g. an If/Else took the other branch).
                from: connections
                    .filter((connection) => connection.toNodeId === node.id)
                    .map((connection) => ({ node: connection.fromNodeId, output: connection.fromOutput })),
            })),
        }))
        let failedNodeId: string | undefined
        try {
            // Nodes run in topological order, but only once a path reaches them: the normal
            // output after success, the "on error" output after a failure, and for a branching
            // node (If/Else) only the output it picked. A node joined from several paths runs
            // when any one of them reaches it. Unreached nodes are skipped, and so is everything
            // that can only be reached through them.
            const reached = new Set([triggerNodeId])
            for (const node of sortedNodes){
                if (!reached.has(node.id)) continue
                const outgoing = connections.filter((connection) => connection.fromNodeId === node.id)
                const onError = outgoing.filter((connection) => connection.fromOutput === ERROR_OUTPUT)
                const executor = getExecutor(node.type as NodeType)
                await step.run(`history-step-start-${node.id}`, () => startStep(executionId, {
                    nodeId: node.id,
                    nodeType: node.type,
                    label: nodeLabel(node.type),
                    position: sortedNodes.indexOf(node),
                    settings: node.data,
                }))
                // Executors describe what they used (resolved prompt, email sent) through report().
                let report: NodeReport = {}
                // Set by branching nodes. Replays give the same answer: the If/Else saves its decision in a step.
                const choice: { output?: string } = {}
                const before = context
                try {
                    context = await executor({
                        data: node.data as Record<string, unknown>,
                        nodeId: node.id,
                        context,
                        step,
                        workflowId,
                        report: (details) => { report = { ...report, ...details } },
                        selectOutput: (output) => { choice.output = output },
                    })
                } catch (error) {
                    const message = error instanceof Error ? error.message : String(error)
                    await step.run(`history-step-end-${node.id}`, () => finishStep(executionId, node.id, { status: "failed", report, error: message }))
                    // Without a fallback the run fails as before.
                    if (onError.length === 0) {
                        failedNodeId = node.id
                        throw error
                    }
                    console.warn("Workflow node failed; following its error path", { workflowId, nodeId: node.id })
                    context = {
                        ...context,
                        lastError: {
                            message: error instanceof Error ? error.message : String(error),
                            nodeId: node.id,
                            nodeType: node.type,
                        },
                    }
                    for (const connection of onError) reached.add(connection.toNodeId)
                    continue
                }
                await step.run(`history-step-end-${node.id}`, () => finishStep(executionId, node.id, {
                    status: "success",
                    report,
                    // A branching node adds no variables; its output in the history is the branch it took.
                    output: contextChanges(before, context) ?? (choice.output ? { branch: choice.output } : undefined),
                }))
                for (const connection of outgoing) {
                    if (connection.fromOutput === ERROR_OUTPUT) continue
                    if (choice.output !== undefined && connection.fromOutput !== choice.output) continue
                    reached.add(connection.toNodeId)
                }
            }
        } catch (error) {
            await step.run("history-failed", () => finishExecution(runId, {
                status: ExecutionStatus.FAILED,
                error: error instanceof Error ? error.message : String(error),
                errorNodeId: failedNodeId,
            }))
            throw error
        }
        await step.run("history-finish", () => finishExecution(runId, { status: ExecutionStatus.SUCCESS }))

        return {
            workflowId,
            result: context,
        }

    }
)
