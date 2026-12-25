/**
 * Design-time variable discovery.
 *
 * Maps each node type to the top-level context keys it injects at runtime,
 * along with representative leaf paths that users can reference in templates.
 * This is the static contract — update when a node's executor output changes.
 */
import { NodeType } from "@/lib/generated/prisma/enums";
import type { Node, Edge } from "@xyflow/react";
import { ARTICLE_FIELDS } from "@/features/rss/config";
import { DEFAULT_ITEM_NAME, DONE_OUTPUT, EACH_OUTPUT } from "@/features/executions/components/for-each/config";
import { WEBHOOK_FIELDS, WEBHOOK_VARIABLE } from "@/features/triggers/webhook-trigger/config";
import { nameProblem, toModifyData } from "@/features/executions/components/modify/config";
import { codeProblem, toCodeData } from "@/features/executions/components/code/config";
import { DRIVE_OUTPUTS, toGoogleDriveData } from "@/features/executions/components/google-drive/config";
import { CALENDAR_OUTPUTS, toGoogleCalendarData } from "@/features/executions/components/google-calendar/config";
import { MEET_OUTPUTS, toGoogleMeetData } from "@/features/executions/components/google-meet/config";
import { APPROVAL_FIELDS, toApprovalData } from "@/features/executions/components/approval/config";
import { DISCORD_FIELDS, toDiscordData } from "@/features/executions/components/discord-message/config";
import { SLACK_FIELDS, toSlackData } from "@/features/executions/components/slack-message/config";
import { TELEGRAM_FIELDS, toTelegramData } from "@/features/executions/components/telegram-message/config";
import { WHATSAPP_FIELDS, toWhatsAppData } from "@/features/executions/components/whatsapp-message/config";
import { GITHUB_FIELDS, GITHUB_TRIGGER_FIELDS, toGithubData } from "@/features/github/config";
import { DOCS_OUTPUTS, toGoogleDocsData } from "@/features/executions/components/google-docs/config";
import { SMS_FIELDS, toSmsData } from "@/features/executions/components/sms-message/config";
import { APIFY_FIELDS, toApifyData } from "@/features/executions/components/apify/config";
import { assetsFields, defaultVariableName, toAssetsData } from "@/features/executions/components/assets/config";
import { DEFAULT_VARIABLE as CARD_VARIABLE, IMAGE_CARD_FIELDS, toImageCardData } from "@/features/executions/components/image-card/config";
import { supabaseFields, toSupabaseData } from "@/features/executions/components/supabase/config";
import { redisFields, toRedisData } from "@/features/executions/components/redis/config";
import { notionFields, toNotionData } from "@/features/executions/components/notion/config";
import { GMAIL_FIELDS } from "@/features/triggers/gmail-trigger/config";

/** Handle id of a node's "on error" output; the run follows it when the node fails. */
export const ERROR_OUTPUT = "error";

export interface VariableInfo {
    /** Handlebars path, e.g.  googleForm.respondentEmail */
    path: string;
    /** Human-readable hint, e.g. "Respondent's email address" */
    description: string;
    /** The node that produces this variable */
    nodeId: string;
    /** Display label for the source node */
    nodeLabel: string;
}

const aiOutput = (data: Record<string, unknown>, provider: string): VariableInfo[] => {
    const name = (data.variableName as string | undefined)?.trim();
    // Without a saved name the node cannot run, so there is nothing to reference yet.
    return name ? [{ path: name, description: `Text written by the ${provider} node`, nodeId: "", nodeLabel: "" }] : [];
};

/**
 * What a For each loop offers: while it repeats ("Each item" side) the current item and its position,
 * and once it is done ("Once complete" side) how it went. `outputs` are the loop's outputs the path to
 * the step asking leads through; when unknown, both are offered.
 */
const forEachOutput = (data: Record<string, unknown>, outputs?: ReadonlySet<string>): VariableInfo[] => {
    const item = (data.itemName as string | undefined)?.trim() || DEFAULT_ITEM_NAME;
    const variable = (path: string, description: string) => ({ path, description, nodeId: "", nodeLabel: "" });
    const inside = !outputs || outputs.has(EACH_OUTPUT);
    const after = !outputs || outputs.has(DONE_OUTPUT);
    return [
        ...(inside ? [
            variable(item, "The item the loop is on. For a spreadsheet row, add the column name: item.Email"),
            variable(`json ${item}`, "The whole item (good for AI prompts)"),
            variable("loop.number", "Which item this is: 1 for the first"),
            variable("loop.index", "Which item this is: 0 for the first"),
        ] : []),
        ...(inside || after ? [variable("loop.total", inside ? "How many items the loop goes through" : "How many items the loop went through")] : []),
        ...(after ? [
            variable("loop.succeeded", "How many items finished"),
            variable("loop.failed", "How many items failed and were skipped"),
            variable("loop.errors", "The items that failed, and why"),
            variable("json loop.results", "What the steps in the loop made for each item that finished (good for a summary email or an AI prompt)"),
        ] : []),
    ];
};

/** What a Modify step leaves behind: the variables its changes add or change. A removed one is gone, so it isn't offered. */
const modifyOutput = (data: Record<string, unknown>): VariableInfo[] => {
    const seen = new Set<string>();
    const variables: VariableInfo[] = [];
    for (const change of toModifyData(data).changes) {
        const name = change.name.trim();
        if (change.action === "remove" || nameProblem(name) || seen.has(name)) continue;
        seen.add(name);
        variables.push({ path: name, description: "Added or changed by a Modify step", nodeId: "", nodeLabel: "" });
    }
    return variables;
};

const codeOutput = (data: Record<string, unknown>): VariableInfo[] => {
    const config = toCodeData(data);
    // Without code, or a usable name, the node cannot run, so there is nothing to reference yet.
    return codeProblem(config) ? [] : [{ path: config.variableName, description: "What a Code step returned", nodeId: "", nodeLabel: "" }];
};

// Static schema: node type → variables it contributes to context
const NODE_OUTPUT_SCHEMA: Record<string, (data: Record<string, unknown>, outputs?: ReadonlySet<string>) => VariableInfo[]> = {
    [NodeType.FOR_EACH]: forEachOutput,

    [NodeType.MODIFY]: modifyOutput,

    [NodeType.CODE]: codeOutput,

    [NodeType.APPROVAL]: (data) => {
        const varName = toApprovalData(data).variableName || "approval";
        return APPROVAL_FIELDS.map(([path, description]) => ({ path: `${varName}.${path}`, description, nodeId: "", nodeLabel: "" }));
    },

    [NodeType.WEBHOOK_TRIGGER]: () => [
        ...WEBHOOK_FIELDS.map(([path, description]) => ({ path: `${WEBHOOK_VARIABLE}.${path}`, description, nodeId: "", nodeLabel: "" })),
        { path: `json ${WEBHOOK_VARIABLE}.body`, description: "The whole body as JSON (good for AI prompts)", nodeId: "", nodeLabel: "" },
    ],

    [NodeType.GOOGLE_FORM_TRIGGER]: (_data) => [
        { path: "googleForm.formId",          description: "Google Form ID",          nodeId: "", nodeLabel: "" },
        { path: "googleForm.formTitle",        description: "Form title",              nodeId: "", nodeLabel: "" },
        { path: "googleForm.responseId",       description: "Submission response ID",  nodeId: "", nodeLabel: "" },
        { path: "googleForm.timestamp",        description: "Submission timestamp",    nodeId: "", nodeLabel: "" },
        { path: "googleForm.respondentEmail",  description: "Respondent's email",      nodeId: "", nodeLabel: "" },
        { path: "googleForm.responses",        description: "All form responses (object)", nodeId: "", nodeLabel: "" },
    ],

    [NodeType.GOOGLE_SHEETS_TRIGGER]: (data) => {
        const varName = (data.variableName as string | undefined) || "googleSheet";
        const columns = [...(Array.isArray(data.columns) ? data.columns as string[] : []), data.watchColumn as string, data.idColumn as string].filter(Boolean);
        return [...new Set(columns)]
            .map((column) => ({ path: `${varName}.row.${/^[A-Za-z_][A-Za-z0-9_]*$/.test(column) ? column : `[${column}]`}`, description: `Value of the ${column} column`, nodeId: "", nodeLabel: "" }))
            .concat(
                { path: `json ${varName}.row`, description: "The whole row, every column with its name (good for AI prompts)", nodeId: "", nodeLabel: "" },
                { path: `${varName}.rowNumber`, description: "Row number in the sheet", nodeId: "", nodeLabel: "" },
            );
    },

    // AI nodes store the reply as plain text under the variable name itself.
    [NodeType.GEMINI]: (data) => aiOutput(data, "Gemini"),
    [NodeType.GROQ]:   (data) => aiOutput(data, "Groq"),
    [NodeType.OPENROUTER]: (data) => aiOutput(data, "OpenRouter"),
    [NodeType.CLOUDFLARE_AI]: (data) => aiOutput(data, "Cloudflare AI"),
    [NodeType.NVIDIA]: (data) => aiOutput(data, "NVIDIA"),
    [NodeType.OPENAI]: (data) => aiOutput(data, "OpenAI"),
    [NodeType.ANTHROPIC]: (data) => aiOutput(data, "Anthropic"),

    [NodeType.STRIPE_TRIGGER]: (_data) => [
        { path: "stripe.eventType", description: "Stripe event type",    nodeId: "", nodeLabel: "" },
        { path: "stripe.eventId",   description: "Stripe event ID",      nodeId: "", nodeLabel: "" },
        { path: "stripe.timestamp", description: "Event timestamp",      nodeId: "", nodeLabel: "" },
        { path: "stripe.data",      description: "Event object",         nodeId: "", nodeLabel: "" },
    ],

    [NodeType.SCHEDULE_TRIGGER]: (_data) => [
        { path: "scheduler.scheduledAt", description: "Scheduled run time (milliseconds)", nodeId: "", nodeLabel: "" },
        { path: "scheduler.timezone",    description: "Schedule timezone",                 nodeId: "", nodeLabel: "" },
    ],

    [NodeType.HTTP_REQUEST]: (data) => {
        const varName = (data.variableName as string | undefined) || "httpRequest";
        return [
            { path: `${varName}.httpResponse.status`,     description: "HTTP status code",   nodeId: "", nodeLabel: "" },
            { path: `${varName}.httpResponse.statusText`, description: "HTTP status text",   nodeId: "", nodeLabel: "" },
            { path: `${varName}.httpResponse.data`,       description: "Response body data", nodeId: "", nodeLabel: "" },
        ];
    },

    [NodeType.GMAIL_SEND]: (data) => {
        const varName = (data.variableName as string | undefined) || "emailResult";
        return [
            { path: varName + ".messageId", description: "Gmail message ID", nodeId: "", nodeLabel: "" },
            { path: varName + ".threadId", description: "Gmail thread ID", nodeId: "", nodeLabel: "" },
            { path: varName + ".sent", description: "Whether Gmail accepted the message", nodeId: "", nodeLabel: "" },
        ];
    },

    [NodeType.GOOGLE_SHEETS]: (data) => {
        const varName = (data.variableName as string | undefined) || "sheets";
        const outputs: Record<string, [string, string][]> = {
            read: [["rows", "Rows as objects keyed by column name"], ["count", "Number of rows returned"]],
            append: [["appended", "Whether a row was added"], ["updatedRange", "Cells that were written"]],
            update: [["updated", "Whether a matching row was updated"], ["row_number", "Matched row number"]],
            append_or_update: [["updated", "Whether an existing row was updated"], ["appended", "Whether a row was added"]],
            clear: [["cleared", "Whether the rows were cleared"]],
        };
        return (outputs[data.operation as string] ?? outputs.read).map(([key, description]) => (
            { path: `${varName}.${key}`, description, nodeId: "", nodeLabel: "" }
        ));
    },

    [NodeType.GOOGLE_DRIVE]: (data) => {
        const config = toGoogleDriveData(data);
        const varName = config.variableName || "drive";
        return DRIVE_OUTPUTS[config.operation]
            .map(([path, description]) => ({ path: `${varName}.${path}`, description, nodeId: "", nodeLabel: "" }))
            .concat(config.operation === "list" ? [{ path: `json ${varName}.files`, description: "Every file found (good for AI prompts)", nodeId: "", nodeLabel: "" }] : []);
    },

    [NodeType.GOOGLE_CALENDAR]: (data) => {
        const config = toGoogleCalendarData(data);
        const varName = config.variableName || "calendar";
        return CALENDAR_OUTPUTS[config.operation]
            .map(([path, description]) => ({ path: `${varName}.${path}`, description, nodeId: "", nodeLabel: "" }))
            .concat(config.operation === "find" ? [{ path: `json ${varName}.events`, description: "Every event found (good for AI prompts)", nodeId: "", nodeLabel: "" }] : []);
    },

    [NodeType.GOOGLE_MEET]: (data) => {
        const varName = toGoogleMeetData(data).variableName || "meet";
        return MEET_OUTPUTS.map(([path, description]) => ({ path: `${varName}.${path}`, description, nodeId: "", nodeLabel: "" }));
    },

    [NodeType.JOB_SCRAPER]: (data) => {
        const varName = (data.variableName as string | undefined) || "jobSearch";
        return [
            { path: `${varName}.total`, description: "Number of listings found", nodeId: "", nodeLabel: "" },
            { path: `${varName}.saved`, description: "Listings inserted or updated in MongoDB", nodeId: "", nodeLabel: "" },
            { path: `${varName}.freshness`, description: "Selected posting freshness filter", nodeId: "", nodeLabel: "" },
            { path: `${varName}.jobs`, description: "Job listings with title, company, location, URL, source, description, and any public HR emails found", nodeId: "", nodeLabel: "" },
            { path: `${varName}.descriptions`, description: "Listings whose full description was read on this run", nodeId: "", nodeLabel: "" },
            { path: `${varName}.descriptionsNote`, description: "How many descriptions were read, and why some listings have none", nodeId: "", nodeLabel: "" },
            { path: `${varName}.computer`, description: "Which of your computers searched the boards that need a browser", nodeId: "", nodeLabel: "" },
            { path: `${varName}.alertNote`, description: "Why a text about your computer could not be sent, if it could not", nodeId: "", nodeLabel: "" },
            { path: `${varName}.summary`, description: "Listings found on each board, and why a board found none", nodeId: "", nodeLabel: "" },
            { path: `${varName}.sourceErrors`, description: "Job boards that could not be reached", nodeId: "", nodeLabel: "" },
        ];
    },

    [NodeType.HR_EMAIL_FINDER]: (data) => {
        const varName = (data.variableName as string | undefined) || "hrContacts";
        return [
            { path: `${varName}.scanned`, description: "Matched jobs checked for HR emails", nodeId: "", nodeLabel: "" },
            { path: `${varName}.found`, description: "Jobs with public HR emails found", nodeId: "", nodeLabel: "" },
            { path: `${varName}.emailsFound`, description: "Number of public HR email addresses discovered", nodeId: "", nodeLabel: "" },
            { path: `${varName}.jobs`, description: "Jobs with discovered company websites and HR emails", nodeId: "", nodeLabel: "" },
            { path: `${varName}.websitesFound`, description: "Jobs whose company website was found", nodeId: "", nodeLabel: "" },
            { path: `${varName}.errors`, description: "Companies whose website could not be found or read", nodeId: "", nodeLabel: "" },
        ];
    },

    [NodeType.FACEBOOK_POST]: (data) => {
        const varName = (data.variableName as string | undefined) || "facebookPost";
        return [
            { path: `${varName}.url`, description: "Link to the published Facebook post", nodeId: "", nodeLabel: "" },
            { path: `${varName}.postId`, description: "Facebook post ID", nodeId: "", nodeLabel: "" },
            { path: `${varName}.pageName`, description: "Page it was posted on", nodeId: "", nodeLabel: "" },
        ];
    },

    [NodeType.INSTAGRAM_POST]: (data) => {
        const varName = (data.variableName as string | undefined) || "instagramPost";
        return [
            { path: `${varName}.url`, description: "Link to the published Instagram post", nodeId: "", nodeLabel: "" },
            { path: `${varName}.mediaId`, description: "Instagram media ID", nodeId: "", nodeLabel: "" },
            { path: `${varName}.username`, description: "Account it was posted to", nodeId: "", nodeLabel: "" },
        ];
    },

    [NodeType.LINKEDIN_POST]: (data) => {
        const varName = (data.variableName as string | undefined) || "linkedinPost";
        return [
            { path: `${varName}.url`, description: "Link to the published LinkedIn post", nodeId: "", nodeLabel: "" },
            { path: `${varName}.postId`, description: "LinkedIn post ID", nodeId: "", nodeLabel: "" },
            { path: `${varName}.name`, description: "Profile it was posted on", nodeId: "", nodeLabel: "" },
        ];
    },

    [NodeType.DISCORD_MESSAGE]: (data) => {
        const varName = toDiscordData(data).variableName || "discord";
        return DISCORD_FIELDS.map(([path, description]) => ({ path: `${varName}.${path}`, description, nodeId: "", nodeLabel: "" }));
    },

    [NodeType.SLACK_MESSAGE]: (data) => {
        const varName = toSlackData(data).variableName || "slack";
        return SLACK_FIELDS.map(([path, description]) => ({ path: `${varName}.${path}`, description, nodeId: "", nodeLabel: "" }));
    },

    [NodeType.TELEGRAM_MESSAGE]: (data) => {
        const varName = toTelegramData(data).variableName || "telegram";
        return TELEGRAM_FIELDS.map(([path, description]) => ({ path: `${varName}.${path}`, description, nodeId: "", nodeLabel: "" }));
    },

    [NodeType.WHATSAPP_MESSAGE]: (data) => {
        const varName = toWhatsAppData(data).variableName || "whatsapp";
        return WHATSAPP_FIELDS.map(([path, description]) => ({ path: `${varName}.${path}`, description, nodeId: "", nodeLabel: "" }));
    },

    [NodeType.SMS_MESSAGE]: (data) => {
        const varName = toSmsData(data).variableName || "sms";
        return SMS_FIELDS.map(([path, description]) => ({ path: `${varName}.${path}`, description, nodeId: "", nodeLabel: "" }));
    },

    [NodeType.GITHUB]: (data) => {
        const config = toGithubData(data);
        return GITHUB_FIELDS[config.operation].map(([path, description]) => ({ path: `${config.variableName || "github"}.${path}`, description, nodeId: "", nodeLabel: "" }));
    },

    [NodeType.GOOGLE_DOCS]: (data) => {
        const config = toGoogleDocsData(data);
        return DOCS_OUTPUTS[config.operation].map(([path, description]) => ({ path: `${config.variableName || "doc"}.${path}`, description, nodeId: "", nodeLabel: "" }));
    },

    [NodeType.GITHUB_TRIGGER]: () => GITHUB_TRIGGER_FIELDS.map(([path, description]) => ({ path: `github.${path}`, description, nodeId: "", nodeLabel: "" })),

    [NodeType.APIFY]: (data) => {
        const varName = toApifyData(data).variableName || "apify";
        return APIFY_FIELDS.map(([path, description]) => ({ path: `${varName}.${path}`, description, nodeId: "", nodeLabel: "" }));
    },

    [NodeType.ASSETS]: (data) => {
        const config = toAssetsData(data);
        const varName = config.variableName || defaultVariableName(config.action, config.kind);
        return assetsFields(config).map(([path, description]) => ({ path: `${varName}.${path}`, description, nodeId: "", nodeLabel: "" }));
    },

    [NodeType.IMAGE_CARD]: (data) => {
        const varName = toImageCardData(data).variableName || CARD_VARIABLE;
        return IMAGE_CARD_FIELDS.map(([path, description]) => ({ path: `${varName}.${path}`, description, nodeId: "", nodeLabel: "" }));
    },

    [NodeType.SUPABASE]: (data) => {
        const config = toSupabaseData(data);
        const varName = config.variableName || "supabase";
        return supabaseFields(config.action).map(([path, description]) => ({ path: `${varName}.${path}`, description, nodeId: "", nodeLabel: "" }));
    },

    [NodeType.REDIS]: (data) => {
        const config = toRedisData(data);
        const varName = config.variableName || "redis";
        return redisFields(config.action).map(([path, description]) => ({ path: `${varName}.${path}`, description, nodeId: "", nodeLabel: "" }));
    },

    [NodeType.NOTION]: (data) => {
        const config = toNotionData(data);
        const varName = config.variableName || "notion";
        return notionFields(config).map(([path, description]) => ({ path: `${varName}.${path}`, description, nodeId: "", nodeLabel: "" }));
    },

    [NodeType.RSS_TRIGGER]: (data) => {
        const varName = (data.variableName as string | undefined) || "article";
        return ARTICLE_FIELDS
            .map(([path, description]) => ({ path: `${varName}.${path}`, description: `New article: ${description.toLowerCase()}`, nodeId: "", nodeLabel: "" }))
            .concat({ path: `json ${varName}`, description: "The whole article (good for AI prompts)", nodeId: "", nodeLabel: "" });
    },

    [NodeType.GMAIL_TRIGGER]: (data) => {
        const varName = (data.variableName as string | undefined) || "email";
        return GMAIL_FIELDS
            .map(([path, description]) => ({ path: `${varName}.${path}`, description: `New email: ${description.charAt(0).toLowerCase()}${description.slice(1)}`, nodeId: "", nodeLabel: "" }))
            .concat({ path: `json ${varName}`, description: "The whole email (good for AI prompts)", nodeId: "", nodeLabel: "" });
    },

    [NodeType.RSS_READ]: (data) => {
        const varName = (data.variableName as string | undefined) || "rss";
        return [
            { path: `json ${varName}.items`, description: "All the articles read (good for AI prompts)", nodeId: "", nodeLabel: "" },
            { path: `${varName}.latest.title`, description: "Title of the newest article", nodeId: "", nodeLabel: "" },
            { path: `${varName}.latest.link`, description: "Link to the newest article", nodeId: "", nodeLabel: "" },
            { path: `${varName}.latest.summary`, description: "Summary of the newest article", nodeId: "", nodeLabel: "" },
            { path: `${varName}.count`, description: "How many articles were read", nodeId: "", nodeLabel: "" },
            { path: `${varName}.feed.title`, description: "Name of the feed", nodeId: "", nodeLabel: "" },
        ];
    },

    [NodeType.MANUAL_TRIGGER]: (_data) => [],
    [NodeType.INITIAL]:        (_data) => [],
};

/**
 * Walk the React Flow graph backwards from `targetNodeId` and collect all
 * variables that upstream nodes produce.
 */
export function getUpstreamVariables(
    targetNodeId: string,
    nodes: Node[],
    edges: Edge[],
): VariableInfo[] {
    // Build adjacency: toNodeId → [edge, ...]
    const incomingEdges = new Map<string, Edge[]>();
    const errorEdges = edges.filter((edge) => edge.sourceHandle === ERROR_OUTPUT);
    for (const edge of edges) {
        const arr = incomingEdges.get(edge.target) ?? [];
        arr.push(edge);
        incomingEdges.set(edge.target, arr);
    }

    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    // For nodes with several outputs (a For each): which outputs the paths to the target leave through.
    const outputsUsed = new Map<string, Set<string>>();

    // BFS upstream
    const visited = new Set<string>();
    const queue = [targetNodeId];
    while (queue.length) {
        const current = queue.shift()!;
        if (visited.has(current)) continue;
        visited.add(current);
        for (const edge of incomingEdges.get(current) ?? []) {
            queue.push(edge.source);
            if (nodeMap.get(edge.source)?.type === NodeType.FOR_EACH) {
                outputsUsed.set(edge.source, (outputsUsed.get(edge.source) ?? new Set()).add(edge.sourceHandle ?? ""));
            }
        }
    }
    visited.delete(targetNodeId); // exclude the node itself
    const errorSources = errorEdges.filter((edge) => edge.target === targetNodeId || visited.has(edge.target));

    const variables: VariableInfo[] = [];

    for (const nodeId of visited) {
        const node = nodeMap.get(nodeId);
        if (!node) continue;

        const type = node.type as string;
        const schemaFn = NODE_OUTPUT_SCHEMA[type];
        if (!schemaFn) continue;

        const nodeLabel =
            (node.data?.name as string | undefined) ??
            (node.data?.variableName as string | undefined) ??
            type;

        const vars = schemaFn(node.data as Record<string, unknown>, outputsUsed.get(nodeId)).map((v) => ({
            ...v,
            nodeId,
            nodeLabel,
        }));

        variables.push(...vars);
    }

    if (errorSources.length) {
        const nodeLabel = "Failed node";
        variables.push(
            { path: "lastError.message", description: "Why the earlier node failed (only set on an error path)", nodeId: errorSources[0].source, nodeLabel },
            { path: "lastError.nodeType", description: "Type of the node that failed", nodeId: errorSources[0].source, nodeLabel },
        );
    }
    // A variable that a Modify step changed is listed once, as the nearest step describes it (the walk above starts at the target).
    const listed = new Set<string>();
    return variables.filter((variable) => !listed.has(variable.path) && listed.add(variable.path));
}

