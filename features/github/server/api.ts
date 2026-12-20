import "server-only";
import { NonRetriableError } from "inngest";
import prisma from "@/lib/db";
import { getCredential } from "@/features/credentials/server/get-credential-value";
import {
    MAX_FILE_CHARS, MAX_LIST, DEFAULT_LIST, operationInfo, parseRepo, readIssueNumber, repoPath, splitList,
    type GithubData,
} from "../config";

const API = "https://api.github.com";
const HEADERS = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "clock-work" };

type GithubError = { message?: string; errors?: { message?: string; code?: string; field?: string }[] };

/** A message a person can act on, from GitHub's answer. */
export function githubErrorMessage(status: number, body: GithubError, headers: Headers | null = null) {
    const message = body.message ?? "";
    if (status === 401) return "GitHub does not accept the token. Save a new one under Credentials.";
    if (status === 403 && headers?.get("x-ratelimit-remaining") === "0") return "GitHub's rate limit is used up for this token. Try again later.";
    if (status === 403 && /resource not accessible|must have|not have permission|admin/i.test(message)) return "The token is not allowed to do that. Give it access to this repository, with the permission this step needs (issues, pull requests, contents or actions).";
    if (status === 403) return message ? `GitHub refused: ${message}` : "GitHub refused the request.";
    if (status === 404) return "GitHub could not find that. Check the repository, number or path. A repository the token cannot see also answers like this.";
    if (status === 410) return "That issue or feature is turned off for this repository.";
    if (status === 422) {
        const detail = body.errors?.map((item) => item.message || `${item.field ?? "a field"} ${item.code ?? "is invalid"}`).filter(Boolean).join("; ");
        return `GitHub did not accept it: ${[message, detail].filter(Boolean).join(" - ") || "invalid data"}.`;
    }
    return message ? `GitHub: ${message}` : `GitHub answered with error ${status}.`;
}

/** The text GitHub put in the way: busy, or the same request would be refused again. */
const isBusy = (status: number, headers: Headers) =>
    status === 429 || status >= 500 || (status === 403 && (headers.get("x-ratelimit-remaining") === "0" || headers.has("retry-after")));

export type GithubCheck =
    | { ok: true; login: string }
    /** `definitive`: GitHub itself said no. Otherwise it could not be reached, which proves nothing. */
    | { ok: false; message: string; definitive: boolean };

/** Asks GitHub whose token this is, when a credential is saved. */
export async function checkGithubToken(token: string): Promise<GithubCheck> {
    try {
        const response = await fetch(`${API}/user`, { headers: { ...HEADERS, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) });
        if (response.ok) {
            const body = await response.json().catch(() => ({})) as { login?: string };
            return { ok: true, login: typeof body.login === "string" ? body.login : "" };
        }
        if (response.status === 401) return { ok: false, message: "GitHub does not accept this token. Check that you copied all of it, and that it has not expired.", definitive: true };
        return { ok: false, message: "GitHub could not check the token just now.", definitive: false };
    } catch {
        return { ok: false, message: "Could not reach GitHub to check the token.", definitive: false };
    }
}

/** The saved token of the step's credential, read inside the step and never returned from it. */
export async function loadGithubToken(workflowId: string, credentialId: string) {
    const owner = await prisma.workFlow.findUnique({ where: { id: workflowId }, select: { userId: true } });
    if (!owner) throw new NonRetriableError("Workflow was not found.");
    let saved: Awaited<ReturnType<typeof getCredential>>;
    try {
        saved = await getCredential(credentialId, owner.userId, "GITHUB");
    } catch (error) {
        throw new NonRetriableError("The saved GitHub token could not be read. Save it again under Credentials.", { cause: error });
    }
    if (!saved) throw new NonRetriableError("The GitHub account chosen in this step was deleted. Choose another in the step's settings and save the workflow.");
    return saved.value;
}

/** What a step asks GitHub: already rendered, so every {{variable}} has its value. */
export type GithubRequest = {
    method: "GET" | "POST" | "PUT" | "PATCH";
    path: string;
    query?: Record<string, string>;
    body?: unknown;
    /** A change on GitHub: when the outcome is unknown, it is never asked twice. */
    writes: boolean;
};

const need = (value: string, what: string) => {
    if (!value) throw new NonRetriableError(`GitHub: The ${what} came out empty: a variable in it had no value.`);
    return value;
};

/** The call for a step's rendered settings. Pure, so it is easy to test. */
export function buildGithubRequest(config: GithubData, rendered: Record<"repo" | "issueNumber" | "title" | "body" | "labels" | "assignees" | "limit" | "path" | "ref" | "tag" | "workflow", string>): GithubRequest {
    const writes = operationInfo(config.operation).writes;
    const target = parseRepo(need(rendered.repo, "repository"));
    if (!target) throw new NonRetriableError(`GitHub: "${rendered.repo.slice(0, 60)}" is not a repository. Write it as owner/name.`);
    const base = `/repos/${repoPath(target)}`;
    const issue = () => {
        const number = readIssueNumber(need(rendered.issueNumber, "issue number"));
        if (number === null) throw new NonRetriableError(`GitHub: "${rendered.issueNumber.slice(0, 40)}" is not an issue number.`);
        return number;
    };
    const limit = () => {
        const value = rendered.limit ? Number(rendered.limit) : DEFAULT_LIST;
        if (!Number.isInteger(value) || value < 1 || value > MAX_LIST) throw new NonRetriableError(`GitHub: The limit must be between 1 and ${MAX_LIST}.`);
        return String(value);
    };

    switch (config.operation) {
        case "create_issue": {
            const labels = splitList(rendered.labels);
            const assignees = splitList(rendered.assignees);
            return { method: "POST", path: `${base}/issues`, writes, body: { title: need(rendered.title.trim(), "title"), body: rendered.body, ...(labels.length ? { labels } : {}), ...(assignees.length ? { assignees } : {}) } };
        }
        case "comment": return { method: "POST", path: `${base}/issues/${issue()}/comments`, writes, body: { body: need(rendered.body.trim(), "comment") } };
        case "add_labels": {
            const labels = splitList(rendered.labels);
            if (!labels.length) throw new NonRetriableError("GitHub: There are no labels to add: a variable in the labels had no value.");
            return { method: "POST", path: `${base}/issues/${issue()}/labels`, writes, body: { labels } };
        }
        case "assign": {
            const assignees = splitList(rendered.assignees);
            if (!assignees.length) throw new NonRetriableError("GitHub: There is no one to assign: a variable in the usernames had no value.");
            return { method: "POST", path: `${base}/issues/${issue()}/assignees`, writes, body: { assignees } };
        }
        case "close_issue": return { method: "PATCH", path: `${base}/issues/${issue()}`, writes, body: { state: "closed" } };
        case "reopen_issue": return { method: "PATCH", path: `${base}/issues/${issue()}`, writes, body: { state: "open" } };
        case "list_issues": {
            const labels = splitList(rendered.labels);
            return { method: "GET", path: `${base}/issues`, writes, query: { state: config.state, per_page: limit(), ...(labels.length ? { labels: labels.join(",") } : {}) } };
        }
        case "list_pulls": return { method: "GET", path: `${base}/pulls`, writes, query: { state: config.state, per_page: limit() } };
        case "get_file": {
            const path = need(rendered.path.replace(/^\/+/, ""), "file path");
            return { method: "GET", path: `${base}/contents/${path.split("/").map(encodeURIComponent).join("/")}`, writes, query: rendered.ref ? { ref: rendered.ref } : {} };
        }
        case "create_release": return { method: "POST", path: `${base}/releases`, writes, body: { tag_name: need(rendered.tag, "tag"), name: rendered.title.trim() || rendered.tag, body: rendered.body, prerelease: config.prerelease } };
        case "dispatch_workflow": return { method: "POST", path: `${base}/actions/workflows/${encodeURIComponent(need(rendered.workflow, "workflow file"))}/dispatches`, writes, body: { ref: need(rendered.ref, "branch or tag") } };
        case "star": return { method: "PUT", path: `/user/starred/${repoPath(target)}`, writes };
    }
}

type Obj = Record<string, unknown>;
const text = (value: unknown, max = 5000) => (typeof value === "string" ? value.slice(0, max) : "");
const login = (value: unknown) => text((value as Obj | null)?.login, 100);

const issueItem = (raw: Obj) => ({
    number: typeof raw.number === "number" ? raw.number : null,
    title: text(raw.title, 300),
    state: text(raw.state, 20),
    url: text(raw.html_url, 300),
    author: login(raw.user),
    labels: (Array.isArray(raw.labels) ? raw.labels : []).map((label) => text((label as Obj).name, 100)).filter(Boolean),
    createdAt: text(raw.created_at, 40),
    body: text(raw.body, 1000),
    isPullRequest: Boolean(raw.pull_request),
});

/** The short result later steps read, from GitHub's long answer. */
export function readGithubResult(config: GithubData, body: unknown): Record<string, unknown> {
    const data = (body && typeof body === "object" ? body : {}) as Obj;
    switch (config.operation) {
        case "create_issue": return { number: data.number, url: text(data.html_url, 300), title: text(data.title, 300), id: data.id };
        case "comment": return { id: data.id, url: text(data.html_url, 300) };
        case "add_labels": return { labels: (Array.isArray(body) ? body : []).map((label) => text((label as Obj).name, 100)) };
        case "assign": return { assignees: (Array.isArray(data.assignees) ? data.assignees : []).map(login) };
        case "close_issue":
        case "reopen_issue": return { number: data.number, state: text(data.state, 20), url: text(data.html_url, 300) };
        case "list_issues": {
            // GitHub lists pull requests among issues; they have their own operation.
            const items = (Array.isArray(body) ? body : []).map((item) => issueItem(item as Obj)).filter((item) => !item.isPullRequest);
            return { count: items.length, items };
        }
        case "list_pulls": {
            const items = (Array.isArray(body) ? body : []).map((item) => ({ ...issueItem(item as Obj), draft: (item as Obj).draft === true, branch: text(((item as Obj).head as Obj | undefined)?.ref, 200), base: text(((item as Obj).base as Obj | undefined)?.ref, 200) }));
            return { count: items.length, items };
        }
        case "get_file": {
            if (Array.isArray(body)) throw new NonRetriableError("GitHub: That path is a folder, not a file.");
            if (data.type !== undefined && data.type !== "file") throw new NonRetriableError("GitHub: That path is not a plain file.");
            const size = typeof data.size === "number" ? data.size : 0;
            let content = "";
            if (data.encoding === "base64" && typeof data.content === "string") {
                content = Buffer.from(data.content, "base64").toString("utf8");
            } else if (size > 1_000_000) {
                throw new NonRetriableError("GitHub: That file is bigger than 1 MB, which this step does not read.");
            }
            return { content: content.slice(0, MAX_FILE_CHARS), truncated: content.length > MAX_FILE_CHARS, sha: text(data.sha, 60), size, url: text(data.html_url, 300) };
        }
        case "create_release": return { id: data.id, url: text(data.html_url, 300), tag: text(data.tag_name, 200) };
        case "dispatch_workflow": return { dispatched: true };
        case "star": return { starred: true };
    }
}

/**
 * Calls GitHub once. A busy answer (429, 5xx, rate limit) means the change was not made, so it is thrown as a plain
 * error and Inngest asks again. When there is no answer at all, a change may or may not have been made: it is
 * never repeated, and the message says to look on GitHub. A read is simply tried again.
 */
export async function callGithub(token: string, request: GithubRequest): Promise<unknown> {
    const query = request.query && Object.keys(request.query).length ? `?${new URLSearchParams(request.query)}` : "";
    let response: Response;
    try {
        response = await fetch(`${API}${request.path}${query}`, {
            method: request.method,
            headers: { ...HEADERS, Authorization: `Bearer ${token}`, ...(request.body ? { "Content-Type": "application/json" } : {}) },
            body: request.body ? JSON.stringify(request.body) : undefined,
            signal: AbortSignal.timeout(30_000),
        });
    } catch (error) {
        const timedOut = error instanceof Error && error.name === "TimeoutError";
        if (request.writes) {
            throw new NonRetriableError(`GitHub did not answer${timedOut ? " in time" : ""}, so this may or may not have been done. Check GitHub before running the step again.`, { cause: error });
        }
        throw new Error(timedOut ? "GitHub took too long to answer." : "Could not reach GitHub.");
    }
    if (response.ok) {
        if (response.status === 204) return {};
        return response.json().catch(() => ({}));
    }
    const body = await response.json().catch(() => ({})) as GithubError;
    const message = githubErrorMessage(response.status, body, response.headers);
    if (isBusy(response.status, response.headers)) throw new Error(message);
    throw new NonRetriableError(message.startsWith("GitHub") ? message : `GitHub: ${message}`);
}
