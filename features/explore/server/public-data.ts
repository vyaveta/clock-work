import "server-only";
import type { Edge, Node } from "@xyflow/react";
import { NodeType } from "@/lib/generated/prisma/enums";
import { publicInputText } from "@/features/executions/components/apify/mask";

/**
 * What a public workflow shows of its steps' settings, and what a fork copies. Both get the same
 * cleaned settings, so a fork never holds anything its page didn't show.
 *
 * Settings tied to the author's own accounts are cleared: they are private, and they wouldn't work
 * for anyone else (every run looks them up under its own owner). Email addresses, secret-looking link
 * parameters and passwords in links are hidden too, in every text setting.
 */
const ACCOUNT_SETTINGS: Record<string, unknown> = {
    // A saved credential (AI keys, a Meta app).
    credentialId: "",
    // The Twilio account a job search texts through.
    smsCredentialId: "",
    // The Facebook Page or Instagram account a post step publishes to.
    pageId: "",
    pageName: "",
    accountId: "",
    accountName: "",
    // A Google spreadsheet's link or id (Sheets steps, the Sheets trigger, job search storage).
    spreadsheet: "",
    // Files and folders in the author's Drive.
    driveFile: "",
    driveFolder: "",
    // The author's calendar, one of its events, and where the author is.
    calendarId: "",
    calendarName: "",
    calendarEvent: "",
    timeZone: "",
    // Who the author asks to approve things (Approval step).
    approverEmail: "",
    // Who the author gets mail from (Gmail trigger).
    mailFrom: "",
    mailTo: "",
    mailSearch: "",
    // Files the author uploaded (a post's image, email attachments).
    image: null,
    attachments: [],
    // An asset or a folder in the author's assets (Assets step). Their names are private too. The first two are what
    // this step was called before it was Assets.
    imageId: "",
    imageName: "",
    assetId: "",
    assetName: "",
    folderId: "",
    folderName: "",
    // The ID of an asset to delete, when it is written out. "{{image.id}}", which points at an earlier step, is kept.
    deleteTemplate: "",
    // Links to files in the author's own storage, with their captions (Assets step). "{{row.image}}" is kept.
    ownLinks: "",
    // The link of a picture on a card (Image card step). "{{image.url}}" is kept.
    photo: "",
};

export const HIDDEN_EMAIL = "[email hidden]";

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/gi;
const LINK = /\bhttps?:\/\/[^\s"'<>`]+/gi;
/** Query parameters that usually carry a secret: key, api_key, x-api-key, access_token, client_secret, sig… */
const SECRET_PARAMETER = /([?&])((?:[\w.-]*[-_.])?(?:key|apikey|token|secret|password|passwd|pwd|auth|signature|sig))=([^&#\s"'<>`]*)/gi;
/** "user:password@" (or just "user@") right after the scheme. */
const LINK_LOGIN = /^(https?:\/\/)[^/?#\s@]+@/i;

function hideInLinks(text: string) {
    return text.replace(LINK, (link) => link
        .replace(LINK_LOGIN, "$1")
        .replace(SECRET_PARAMETER, (match, separator: string, name: string, value: string) => value ? `${separator}${name}=hidden` : match));
}

const hideInText = (text: string) => hideInLinks(text).replace(EMAIL, HIDDEN_EMAIL);

function scrub(value: unknown): unknown {
    if (typeof value === "string") return hideInText(value);
    if (Array.isArray(value)) return value.map(scrub);
    if (value && typeof value === "object") {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, scrub(item)]));
    }
    return value;
}

/** "{{drive.files.[0].id}}" or "{{calendar.id}}" points at an earlier step, not at anything of the author's. */
const isVariableOnly = (value: unknown) => typeof value === "string" && /^\s*\{\{[^{}"']+\}\}\s*$/.test(value);
/** Links that all come from earlier steps, one or more lines of them, each with or without a caption that does too. */
const areVariablesOnly = (value: unknown) => typeof value === "string" && /^(?:[\s|]|\{\{[^{}"']+\}\})+$/.test(value);

/** Who a message step writes to: a phone number, or a Telegram chat. Both belong to the author (or to people the author knows). */
const RECIPIENT_SETTING: Record<string, string> = { [NodeType.WHATSAPP_MESSAGE]: "to", [NodeType.SMS_MESSAGE]: "to", [NodeType.TELEGRAM_MESSAGE]: "chatId", [NodeType.JOB_SCRAPER]: "smsTo" };

/**
 * What the database steps say about the author's own data: the names of their tables, columns and keys, and the
 * values they write. Kept only when it points at an earlier step ("{{item.id}}"), which is not anyone's data.
 */
const DATA_TEXT: Record<string, string[]> = {
    [NodeType.SUPABASE]: ["table", "schema", "columns", "orderBy", "onConflict", "functionName", "valuesVariable"],
    [NodeType.REDIS]: ["key", "value", "fieldNames", "fieldsVariable"],
    // A document is named and written by its author; the document and folder themselves are cleared as `driveFile` and `driveFolder`.
    [NodeType.GOOGLE_DOCS]: ["title", "content"],
    // A repository, issue, file or tag is the author own, and so is what they write about it.
    [NodeType.GITHUB]: ["repo", "issueNumber", "title", "body", "labels", "assignees", "path", "ref", "tag", "workflow"],
    // A page or database is the author's own (its link holds its name), and so is what they write and look for.
    [NodeType.NOTION]: ["database", "dataSource", "page", "title", "content", "query", "sortBy"],
};
/** The same, in lists: the filters and column values of a Supabase step, the fields of a Redis hash, a Notion step's properties and filters. */
const DATA_LISTS: Record<string, string[]> = {
    [NodeType.SUPABASE]: ["filters", "values"],
    [NodeType.REDIS]: ["fields"],
    [NodeType.NOTION]: ["properties", "filters"],
};

/**
 * A Modify step's typed-in values are whatever its author wrote: a name, a phone number, an address. They are
 * hidden unless the author ticked "safe to share" on that row, and `{{variables}}` are always kept (they point at an
 * earlier step, not at anyone's data). The row's variable name, action and type stay, so the page still shows what
 * the step does. Only a real `true` counts as the tick: anything else in saved data keeps the row private.
 */
function publicModifyChanges(changes: unknown[]): unknown[] {
    return changes.map((item) => {
        if (!item || typeof item !== "object" || Array.isArray(item)) return item;
        const change = item as Record<string, unknown>;
        if (change.shareValue === true) return change;
        const row = { ...change };
        delete row.hidden;
        let hidden = false;
        for (const key of ["value", "replaceWith"] as const) {
            const text = row[key];
            if (typeof text === "string" && text.trim() && !isVariableOnly(text)) {
                row[key] = "";
                hidden = true;
            }
        }
        return hidden ? { ...row, hidden: true } : row;
    });
}

/**
 * A step's settings as other people may see and fork them. The step's type is only needed for settings that
 * hold free-form text with secrets in it: the Actor input of an Apify step can carry a cookie or a password.
 */
export function publicNodeData(data: unknown, type?: string): Record<string, unknown> {
    const settings = data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : {};
    const cleared = Object.fromEntries(Object.entries(settings).map(([key, value]) =>
        [key, Object.hasOwn(ACCOUNT_SETTINGS, key) && !(key === "ownLinks" ? areVariablesOnly(value) : /^(drive|calendarEvent|deleteTemplate|photo$)/.test(key) && isVariableOnly(value)) ? ACCOUNT_SETTINGS[key] : value]));
    if (type === NodeType.APIFY && typeof cleared.input === "string") cleared.input = publicInputText(cleared.input);
    // Kept only when it is a variable from an earlier step ("{{trigger.phone}}"), which is not anyone's number.
    const recipient = type ? RECIPIENT_SETTING[type] : undefined;
    if (recipient && typeof cleared[recipient] === "string" && !isVariableOnly(cleared[recipient])) cleared[recipient] = "";
    // A database step's table, column and key names and the values it writes are the author's own data.
    for (const key of (type && DATA_TEXT[type]) || []) {
        if (typeof cleared[key] === "string" && !isVariableOnly(cleared[key])) cleared[key] = "";
    }
    for (const key of (type && DATA_LISTS[type]) || []) {
        if (Array.isArray(cleared[key])) cleared[key] = [];
    }
    // A Google Docs step keeps the text it looks for (a placeholder like [name]) but not what replaces it.
    if (type === NodeType.GOOGLE_DOCS && Array.isArray(cleared.pairs)) {
        cleared.pairs = cleared.pairs.map((pair) => {
            if (!pair || typeof pair !== "object" || Array.isArray(pair)) return pair;
            const row = pair as Record<string, unknown>;
            return typeof row.replaceWith === "string" && row.replaceWith.trim() && !isVariableOnly(row.replaceWith) ? { ...row, replaceWith: "" } : row;
        });
    }
    if (type === NodeType.MODIFY) {
        // Anything that isn't a list of rows is dropped rather than shown as it is.
        cleared.changes = Array.isArray(cleared.changes) ? publicModifyChanges(cleared.changes) : [];
    }
    // Code can hold anything its author typed, keys and phone numbers included: hidden unless they ticked to share it.
    // Only a real `true` counts, as for a Modify row. `hidden` lets the dialog say why the box is empty.
    if (type === NodeType.CODE) {
        delete cleared.hidden;
        if (cleared.shareCode !== true && cleared.code !== undefined) {
            if (typeof cleared.code !== "string" || cleared.code.trim()) cleared.hidden = true;
            cleared.code = "";
        }
    }
    return scrub(cleared) as Record<string, unknown>;
}

/**
 * A step's settings for a fork. The same as what the page shows, except that a Gmail trigger starts
 * out not set up: with its interval kept and the author's sender cleared, it would begin reading its
 * new owner's mailbox, with weaker filters, the moment they saved the workflow.
 */
export function forkNodeData(type: string, data: unknown) {
    const settings = publicNodeData(data, type);
    if (type === NodeType.GMAIL_TRIGGER) delete settings.interval;
    // The author's "safe to share" tick is theirs: a fork starts with every row private again, so what the
    // new owner types is not shared the day they publish their own copy. The same for a Code step's tick.
    if (type === NodeType.CODE) delete settings.shareCode;
    if (type === NodeType.MODIFY && Array.isArray(settings.changes)) {
        settings.changes = settings.changes.map((item) => {
            if (!item || typeof item !== "object") return item;
            const row = { ...(item as Record<string, unknown>) };
            delete row.shareValue;
            return row;
        });
    }
    return settings;
}

type StoredNode = { id: string; type: string; position: unknown; data: unknown };
type StoredConnection = { fromNodeId: string; toNodeId: string; fromOutput: string; toInput: string };

const point = (position: unknown) => {
    const value = position as { x?: unknown; y?: unknown } | null;
    return { x: Number(value?.x) || 0, y: Number(value?.y) || 0 };
};

/** Steps that do something: everything but the "add your first step" placeholder. */
export const realSteps = <T extends { type: string }>(nodes: T[]) => nodes.filter((node) => node.type !== NodeType.INITIAL);

/**
 * The canvas for a public page. Steps get stand-in ids ("step-1"…), because a step's real id is
 * what its trigger and live run status are addressed by.
 */
export function publicGraph(nodes: StoredNode[], connections: StoredConnection[]) {
    const steps = realSteps(nodes).sort((a, b) => point(a.position).x - point(b.position).x || point(a.position).y - point(b.position).y);
    const ids = new Map(steps.map((node, index) => [node.id, `step-${index + 1}`]));
    const shownNodes: Node[] = steps.map((node, index) => ({
        id: `step-${index + 1}`,
        type: node.type,
        position: point(node.position),
        data: publicNodeData(node.data, node.type),
    }));
    const shownEdges: Edge[] = connections.flatMap((connection, index) => {
        const source = ids.get(connection.fromNodeId);
        const target = ids.get(connection.toNodeId);
        return source && target
            ? [{ id: `link-${index + 1}`, source, target, sourceHandle: connection.fromOutput, targetHandle: connection.toInput }]
            : [];
    });
    return { nodes: shownNodes, edges: shownEdges };
}

type AuthorRow = {
    id: string;
    name: string;
    image: string | null;
    updatedAt: Date;
    profile: { isPublic: boolean } | null;
};

/** The fields `author()` needs; select them on a workflow's `user`. */
export const AUTHOR_SELECT = {
    id: true,
    name: true,
    image: true,
    updatedAt: true,
    profile: { select: { isPublic: true } },
} as const;

/** A profile is public unless its owner turned that off. Users who never opened the setting are public. */
export const isProfilePublic = (profile: { isPublic: boolean } | null | undefined) => profile?.isPublic ?? true;

/**
 * A picture other people can load. Uploaded photos are data URLs of up to 150 KB, too big to send
 * with every card, so they're served by the avatar route, which checks the profile is public.
 */
export function avatarUrl(user: { id: string; image: string | null; updatedAt: Date }) {
    if (!user.image) return null;
    if (user.image.startsWith("data:")) return `/api/people/${encodeURIComponent(user.id)}/avatar?v=${user.updatedAt.getTime()}`;
    return user.image.startsWith("https://") ? user.image : null;
}

/** Who made a workflow, as the viewer may see them: null for a private profile (shown as "Private user"). */
export function author(user: AuthorRow, viewerId: string) {
    const isSelf = user.id === viewerId;
    if (!isSelf && !isProfilePublic(user.profile)) return null;
    return { id: user.id, name: user.name, image: avatarUrl(user), isSelf };
}

export type PublicAuthor = NonNullable<ReturnType<typeof author>>;
