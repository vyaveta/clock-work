import { NodeType } from "@/lib/generated/prisma/enums";
import { describeGithubTrigger, toGithubTriggerData } from "@/features/github/config";
import { describeSchedule } from "@/features/triggers/scheduler-trigger/schedule-utils";
import { RSS_INTERVALS, describeFeeds, toRssTriggerData } from "@/features/rss/config";
import { GMAIL_INTERVALS, describeGmailTrigger, toGmailTriggerData } from "@/features/triggers/gmail-trigger/config";

/**
 * A short description of a workflow for the list page: which steps it has, in order,
 * and what starts it ("Weekdays at 09:00", "New row in Leads").
 */

export const TRIGGER_TYPES = new Set<string>([
    NodeType.MANUAL_TRIGGER,
    NodeType.SCHEDULE_TRIGGER,
    NodeType.GOOGLE_SHEETS_TRIGGER,
    NodeType.GOOGLE_FORM_TRIGGER,
    NodeType.STRIPE_TRIGGER,
    NodeType.RSS_TRIGGER,
    NodeType.GMAIL_TRIGGER,
    NodeType.WEBHOOK_TRIGGER,
    NodeType.GITHUB_TRIGGER,
]);

export { describeSchedule };

function describeTrigger(type: string, data: Record<string, unknown>) {
    switch (type) {
        case NodeType.MANUAL_TRIGGER:
            return "Started by hand";
        case NodeType.SCHEDULE_TRIGGER:
            return describeSchedule(data.schedule);
        case NodeType.GOOGLE_SHEETS_TRIGGER: {
            const sheet = typeof data.sheetName === "string" && data.sheetName ? data.sheetName : null;
            if (!sheet) return "When a sheet changes";
            return data.event === "column_value" && data.watchColumn ? `"${data.watchColumn}" changes in ${sheet}` : `New row in ${sheet}`;
        }
        case NodeType.GOOGLE_FORM_TRIGGER:
            return "On a Google Form response";
        case NodeType.STRIPE_TRIGGER:
            return "On a Stripe event";
        case NodeType.WEBHOOK_TRIGGER:
            return "When its URL is called";
        case NodeType.GITHUB_TRIGGER:
            return describeGithubTrigger(toGithubTriggerData(data));
        case NodeType.RSS_TRIGGER: {
            const config = toRssTriggerData(data);
            const feeds = describeFeeds(config.feedUrls);
            const every = RSS_INTERVALS.find((interval) => interval.value === config.interval)?.label;
            return feeds ? `New article in ${feeds} (checked every ${every})` : "When a feed has a new article";
        }
        case NodeType.GMAIL_TRIGGER: {
            const config = toGmailTriggerData(data);
            const every = GMAIL_INTERVALS.find((interval) => interval.value === config.interval)?.label;
            return `${describeGmailTrigger(config)} (checked every ${every})`;
        }
        default:
            return "Workflow trigger";
    }
}

type StoredNode = { type: string; position: unknown; data: unknown };

const point = (position: unknown) => {
    const value = position as { x?: number; y?: number } | null;
    return { x: Number(value?.x) || 0, y: Number(value?.y) || 0 };
};

export function summarizeNodes(nodes: StoredNode[]) {
    const real = nodes.filter((node) => node.type !== NodeType.INITIAL);
    // Left to right, the way the canvas reads.
    const byPosition = (a: StoredNode, b: StoredNode) => point(a.position).x - point(b.position).x || point(a.position).y - point(b.position).y;
    const triggers = real.filter((node) => TRIGGER_TYPES.has(node.type)).sort(byPosition);
    const actions = real.filter((node) => !TRIGGER_TYPES.has(node.type)).sort(byPosition);
    return {
        nodeCount: real.length,
        steps: [...triggers, ...actions].map((node) => node.type),
        triggers: triggers.map((node) => ({ type: node.type, summary: describeTrigger(node.type, (node.data ?? {}) as Record<string, unknown>) })),
    };
}
