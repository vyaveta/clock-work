import { NonRetriableError } from "inngest"
import prisma from "@/lib/db"
import { getCredentialValue } from "@/features/credentials/server/get-credential-value"
import { withNodeStatus } from "@/features/executions/lib/node-status"
import type { NodeExecutor } from "@/features/executions/types"
import { createNotionClient } from "./client"
import type { NotionData } from "./config"
import { runNotionStep } from "./step"

/** The integration token the step uses, of the workflow's owner. Called inside the step that uses it. */
async function loadToken(workflowId: string, credentialId: string) {
    const owner = await prisma.workFlow.findUnique({ where: { id: workflowId }, select: { userId: true } })
    if (!owner) throw new NonRetriableError("Workflow was not found.")

    let token: string | null
    try {
        token = await getCredentialValue(credentialId, owner.userId, "NOTION")
    } catch (error) {
        throw new NonRetriableError("The saved Notion token could not be read. Save it again under Credentials.", { cause: error })
    }
    if (!token) throw new NonRetriableError("The Notion integration chosen in this step was deleted. Choose another in the step's settings and save the workflow.")
    return token
}

export const notionExecutor: NodeExecutor<Partial<NotionData>> = (params) =>
    withNodeStatus(params.step, params.nodeId, "The Notion step failed", () =>
        runNotionStep(params, { loadToken, createClient: (token) => createNotionClient(token) }))
