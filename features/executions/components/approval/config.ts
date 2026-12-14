import { HAS_VARIABLE, RESERVED_NAMES } from "../for-each/config"

/** Output handle ids. They are saved as each connection's `fromOutput`, so don't rename them. */
export const APPROVED_OUTPUT = "approved"
export const REJECTED_OUTPUT = "rejected"
export const APPROVAL_OUTPUTS = [APPROVED_OUTPUT, REJECTED_OUTPUT] as const

/** The event that wakes a waiting run. It only says which request was answered; the database holds the answer. */
export const APPROVAL_EVENT = "approval/decided"

/**
 * How long a request can wait. The values are Inngest durations. No longer than a Delay (7 days):
 * on Inngest's free plan a whole run, waits included, ends after 30 days.
 */
export const APPROVAL_TIMEOUTS = [
    { value: "1h", label: "1 hour", ms: 3_600_000 },
    { value: "1d", label: "1 day", ms: 86_400_000 },
    { value: "3d", label: "3 days", ms: 3 * 86_400_000 },
    { value: "7d", label: "7 days", ms: 7 * 86_400_000 },
] as const

export type ApprovalTimeout = (typeof APPROVAL_TIMEOUTS)[number]["value"]

export const timeoutOf = (value: unknown) => APPROVAL_TIMEOUTS.find((option) => option.value === value) ?? APPROVAL_TIMEOUTS[2]

/** Limits for the filled-in text. A longer title or note is cut; longer text to review is refused. */
export const MAX_TITLE = 200
/** The question as typed, variables and all, can be longer than what it fills in to. */
const MAX_TITLE_SETTING = 500
export const MAX_DETAILS = 4_000
export const MAX_CONTENT = 20_000
export const MAX_COMMENT = 2_000

export type ApprovalData = {
    variableName: string
    /** What is being asked, e.g. "Send this to {{item.name}}?" */
    title: string
    /** More context for the person deciding. They can't change it. */
    details: string
    /** Text to review, e.g. "{{gemini}}". Empty for a plain yes or no. */
    content: string
    /** Lets the person deciding change that text before approving. */
    editable: boolean
    /** Also email a link to decide from. */
    sendEmail: boolean
    /** Who gets that email. Empty means the workflow's owner. */
    approverEmail: string
    expiresIn: ApprovalTimeout
}

export const DEFAULT_APPROVAL: ApprovalData = {
    variableName: "approval",
    title: "",
    details: "",
    content: "",
    editable: false,
    sendEmail: false,
    approverEmail: "",
    expiresIn: "3d",
}

/** A step's saved settings, with anything missing or of the wrong kind replaced by the default. */
export function toApprovalData(raw: unknown): ApprovalData {
    const data = raw && typeof raw === "object" ? raw as Record<string, unknown> : {}
    const text = (key: keyof ApprovalData) => typeof data[key] === "string" ? data[key] as string : DEFAULT_APPROVAL[key] as string
    return {
        variableName: text("variableName"),
        title: text("title"),
        details: text("details"),
        content: text("content"),
        editable: data.editable === true,
        sendEmail: data.sendEmail === true,
        approverEmail: text("approverEmail").trim(),
        expiresIn: timeoutOf(data.expiresIn).value,
    }
}

const VARIABLE_NAME = /^[A-Za-z_$][A-Za-z0-9_$]*$/
export const ONE_EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/

export type ApprovalField = "variableName" | "title" | "details" | "content" | "approverEmail"

/** The first thing wrong with a step's settings, or null. Used by the dialog and by the run. */
export function approvalProblem(data: ApprovalData): { field: ApprovalField; message: string } | null {
    const problem = (field: ApprovalField, message: string) => ({ field, message })
    if (!VARIABLE_NAME.test(data.variableName)) return problem("variableName", "Name the result with letters, numbers and underscores, starting with a letter.")
    if (RESERVED_NAMES.includes(data.variableName)) return problem("variableName", `The workflow uses "${data.variableName}" itself. Pick another name.`)
    if (!data.title.trim()) return problem("title", "Say what needs approving.")
    if (data.title.length > MAX_TITLE_SETTING) return problem("title", `Keep the question under ${MAX_TITLE_SETTING} characters.`)
    if (data.details.length > MAX_DETAILS) return problem("details", `Keep the details under ${MAX_DETAILS.toLocaleString()} characters.`)
    if (data.content.length > MAX_CONTENT) return problem("content", `Keep the text under ${MAX_CONTENT.toLocaleString()} characters.`)
    if (data.sendEmail && data.approverEmail) {
        // Only a typed address: a variable would let incoming data choose who approves.
        if (HAS_VARIABLE.test(data.approverEmail)) return problem("approverEmail", "Type the address itself. A variable can't choose who approves.")
        if (!ONE_EMAIL.test(data.approverEmail)) return problem("approverEmail", "Enter one valid email address.")
    }
    return null
}

export type ApprovalDecision = "approved" | "rejected" | "expired"

/** What later steps get as {{approval}}. */
export type ApprovalResult = {
    approved: boolean
    decision: ApprovalDecision
    /** The text as approved, after any edits. */
    text: string
    comment: string
    decidedAt: string
}

/** What later steps can read from the result. */
export const APPROVAL_FIELDS: [path: string, description: string][] = [
    ["approved", "true if it was approved"],
    ["decision", "approved, rejected or expired"],
    ["text", "The text to review as approved, with any edits"],
    ["comment", "What the person wrote, if anything"],
    ["decidedAt", "When it was answered"],
]

export const DECISION_LABELS: Record<ApprovalDecision, string> = {
    approved: "Approved",
    rejected: "Rejected",
    expired: "No answer in time",
}
