/**
 * GitHub, shared by the editor (dialogs, canvas lines), the webhook route and the run. Written up in
 * documentation/GITHUB_NODES.md; keep the two in step. Nothing here talks to GitHub.
 */

/** A GitHub personal access token: classic (ghp_), fine-grained (github_pat_) or an app's (gho_, ghu_, ghs_). A loose check only. */
export const GITHUB_TOKEN_PATTERN = /^(ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|gh[ousr]_[A-Za-z0-9]{30,})$/;

export const maskGithubToken = (token: string) => {
    const prefix = token.match(/^(github_pat_|gh[pousr]_)/)?.[0] ?? token.slice(0, 3);
    return token.length >= prefix.length + 12 ? `${prefix}…${token.slice(-4)}` : "…";
};

const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;

/** "owner/name", or any github.com link into a repository ("https://github.com/owner/name/issues/3"). */
export function parseRepo(raw: string): { owner: string; repo: string } | null {
    const text = raw.trim().replace(/^git@github\.com:/i, "").replace(/^https?:\/\/(www\.)?github\.com\//i, "").replace(/^github\.com\//i, "");
    const [owner, name, ...rest] = text.split("/");
    if (!owner || !name || (rest.length && !/^https?:|^git@|^github\.com/i.test(raw.trim()))) return null;
    const repo = name.replace(/\.git$/i, "");
    if (!OWNER.test(owner) || !REPO.test(repo) || repo === "." || repo === "..") return null;
    return { owner, repo };
}

/** What GitHub needs in the address: owner and repository, each safe to put in a path. */
export const repoPath = (value: { owner: string; repo: string }) => `${encodeURIComponent(value.owner)}/${encodeURIComponent(value.repo)}`;

/* ---------------------------------- the action step ---------------------------------- */

export type GithubOperation =
    | "create_issue" | "comment" | "add_labels" | "assign" | "close_issue" | "reopen_issue"
    | "list_issues" | "list_pulls" | "get_file" | "create_release" | "dispatch_workflow" | "star";

/** What an operation needs filled in, so the dialog shows only those fields. */
export type GithubField = "repo" | "issueNumber" | "title" | "body" | "labels" | "assignees" | "state" | "limit" | "path" | "ref" | "tag" | "workflow" | "prerelease";

type OperationInfo = { value: GithubOperation; label: string; group: string; hint: string; fields: GithubField[]; /** Changes something on GitHub: never tried twice when the outcome is unknown. */ writes: boolean };

export const GITHUB_OPERATIONS: OperationInfo[] = [
    { value: "create_issue", label: "Create an issue", group: "Issues", hint: "Opens a new issue.", fields: ["repo", "title", "body", "labels", "assignees"], writes: true },
    { value: "comment", label: "Comment on an issue or pull request", group: "Issues", hint: "Adds a comment. Issues and pull requests share numbers, so either works.", fields: ["repo", "issueNumber", "body"], writes: true },
    { value: "add_labels", label: "Add labels", group: "Issues", hint: "Adds labels to an issue or pull request. Labels that don't exist yet are created.", fields: ["repo", "issueNumber", "labels"], writes: true },
    { value: "assign", label: "Assign people", group: "Issues", hint: "Assigns GitHub users to an issue or pull request.", fields: ["repo", "issueNumber", "assignees"], writes: true },
    { value: "close_issue", label: "Close an issue", group: "Issues", hint: "Closes an issue or pull request.", fields: ["repo", "issueNumber"], writes: true },
    { value: "reopen_issue", label: "Reopen an issue", group: "Issues", hint: "Opens a closed issue or pull request again.", fields: ["repo", "issueNumber"], writes: true },
    { value: "list_issues", label: "List issues", group: "Read", hint: "Finds issues. Use the list in a For each item step.", fields: ["repo", "state", "labels", "limit"], writes: false },
    { value: "list_pulls", label: "List pull requests", group: "Read", hint: "Finds pull requests. Use the list in a For each item step.", fields: ["repo", "state", "limit"], writes: false },
    { value: "get_file", label: "Read a file", group: "Read", hint: "Reads a text file from the repository.", fields: ["repo", "path", "ref"], writes: false },
    { value: "create_release", label: "Create a release", group: "Repository", hint: "Publishes a release for a tag. The tag is created from the default branch when it doesn't exist.", fields: ["repo", "tag", "title", "body", "prerelease"], writes: true },
    { value: "dispatch_workflow", label: "Run a GitHub Actions workflow", group: "Repository", hint: "Starts a workflow that has a workflow_dispatch trigger.", fields: ["repo", "workflow", "ref"], writes: true },
    { value: "star", label: "Star a repository", group: "Repository", hint: "Stars the repository for the account behind the token.", fields: ["repo"], writes: true },
];

export const operationInfo = (operation: GithubOperation) => GITHUB_OPERATIONS.find((item) => item.value === operation) ?? GITHUB_OPERATIONS[0];

export type GithubData = {
    variableName: string;
    credentialId: string;
    operation: GithubOperation;
    /** owner/name or a link to the repository. May hold {{variables}}. */
    repo: string;
    issueNumber: string;
    title: string;
    body: string;
    /** Comma or line separated. */
    labels: string;
    assignees: string;
    state: "open" | "closed" | "all";
    limit: string;
    path: string;
    ref: string;
    tag: string;
    workflow: string;
    prerelease: boolean;
};

export const DEFAULT_GITHUB: GithubData = {
    variableName: "github",
    credentialId: "",
    operation: "create_issue",
    repo: "",
    issueNumber: "",
    title: "",
    body: "",
    labels: "",
    assignees: "",
    state: "open",
    limit: "20",
    path: "",
    ref: "",
    tag: "",
    workflow: "",
    prerelease: false,
};

export const MAX_LIST = 100;
export const DEFAULT_LIST = 20;
/** The longest file text kept in a run's data. */
export const MAX_FILE_CHARS = 100_000;
/** What an issue or comment body may hold on GitHub. */
export const MAX_BODY_CHARS = 65_000;

const text = (value: unknown, fallback = "") => (typeof value === "string" ? value : fallback);
const HAS_VARIABLE = /\{\{[^}]+\}\}/;

export function toGithubData(raw: unknown): GithubData {
    const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    return {
        variableName: text(data.variableName, DEFAULT_GITHUB.variableName),
        credentialId: text(data.credentialId),
        operation: GITHUB_OPERATIONS.some((item) => item.value === data.operation) ? data.operation as GithubOperation : DEFAULT_GITHUB.operation,
        repo: text(data.repo).trim(),
        issueNumber: text(data.issueNumber).trim(),
        title: text(data.title),
        body: text(data.body),
        labels: text(data.labels),
        assignees: text(data.assignees),
        state: data.state === "closed" || data.state === "all" ? data.state : "open",
        limit: text(data.limit, DEFAULT_GITHUB.limit).trim(),
        path: text(data.path).trim(),
        ref: text(data.ref).trim(),
        tag: text(data.tag).trim(),
        workflow: text(data.workflow).trim(),
        prerelease: data.prerelease === true,
    };
}

/** Splits "bug, help wanted" or lines into a clean list, without repeats. */
export const splitList = (value: string) => [...new Set(value.split(/[\n,]/).map((item) => item.trim().replace(/^@/, "")).filter(Boolean))];

export const parseIssueNumber = (value: string) => (/^#?\s*\d{1,9}$/.test(value.trim()) ? Number(value.replace(/[#\s]/g, "")) : null);

/** "https://github.com/o/r/issues/12" or "#12" or "12". */
export function readIssueNumber(value: string) {
    const link = /\/(?:issues|pull)\/(\d{1,9})(?:[/?#].*)?$/.exec(value.trim());
    return link ? Number(link[1]) : parseIssueNumber(value);
}

export type GithubProblem = { field: GithubField | "variableName" | "credentialId"; message: string };

/** The first thing wrong with a step's settings, or null. Variables are only known during a run, so they pass here. */
export function githubProblem(data: GithubData): GithubProblem | null {
    const info = operationInfo(data.operation);
    const problem = (field: GithubProblem["field"], message: string) => ({ field, message });
    if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(data.variableName)) return problem("variableName", "Use letters, numbers and underscores, starting with a letter.");
    if (!data.credentialId) return problem("credentialId", "Choose the GitHub account to use.");
    const needs = (field: GithubField) => info.fields.includes(field);
    if (needs("repo") && !data.repo) return problem("repo", "Enter the repository, like owner/name.");
    if (needs("repo") && !HAS_VARIABLE.test(data.repo) && !parseRepo(data.repo)) return problem("repo", "That is not a repository. Write it as owner/name, or paste its GitHub link.");
    if (needs("issueNumber") && !data.issueNumber) return problem("issueNumber", "Enter the issue or pull request number.");
    if (needs("issueNumber") && !HAS_VARIABLE.test(data.issueNumber) && readIssueNumber(data.issueNumber) === null) return problem("issueNumber", "Enter a number like 12, or the link to the issue.");
    if (data.operation === "create_issue" && !data.title.trim()) return problem("title", "Give the issue a title.");
    if (data.operation === "create_release" && !data.tag) return problem("tag", "Enter the tag to release, like v1.2.0.");
    if (data.operation === "comment" && !data.body.trim()) return problem("body", "Write the comment.");
    if (data.operation === "add_labels" && !splitList(data.labels).length && !HAS_VARIABLE.test(data.labels)) return problem("labels", "Enter at least one label.");
    if (data.operation === "assign" && !splitList(data.assignees).length && !HAS_VARIABLE.test(data.assignees)) return problem("assignees", "Enter at least one GitHub username.");
    if (data.operation === "get_file" && !data.path) return problem("path", "Enter the file's path in the repository, like README.md.");
    if (data.operation === "dispatch_workflow" && !data.workflow) return problem("workflow", "Enter the workflow's file name, like deploy.yml.");
    if (data.operation === "dispatch_workflow" && !data.ref) return problem("ref", "Enter the branch or tag to run it on, like main.");
    if (needs("limit") && !HAS_VARIABLE.test(data.limit) && !(/^\d{1,3}$/.test(data.limit) && Number(data.limit) >= 1 && Number(data.limit) <= MAX_LIST)) return problem("limit", `Choose between 1 and ${MAX_LIST}.`);
    if (data.body.length > MAX_BODY_CHARS) return problem("body", `GitHub allows ${MAX_BODY_CHARS.toLocaleString()} characters.`);
    return null;
}

/** What later steps can read, by operation. */
export const GITHUB_FIELDS: Record<GithubOperation, [path: string, description: string][]> = {
    create_issue: [["number", "The new issue's number"], ["url", "A link to it"], ["title", "Its title"], ["id", "GitHub's id for it"]],
    comment: [["id", "The comment's id"], ["url", "A link to the comment"]],
    add_labels: [["labels", "All labels on the issue now, as a list"]],
    assign: [["assignees", "Everyone assigned now, as a list of usernames"]],
    close_issue: [["number", "The issue's number"], ["state", "closed"], ["url", "A link to it"]],
    reopen_issue: [["number", "The issue's number"], ["state", "open"], ["url", "A link to it"]],
    list_issues: [["count", "How many were found"], ["items", "The issues, for a For each item step"], ["items.[0].title", "The first issue's title"]],
    list_pulls: [["count", "How many were found"], ["items", "The pull requests, for a For each item step"], ["items.[0].title", "The first one's title"]],
    get_file: [["content", "The file's text"], ["sha", "Its version id"], ["size", "Its size in bytes"], ["url", "A link to it"]],
    create_release: [["id", "The release's id"], ["url", "A link to it"], ["tag", "Its tag"]],
    dispatch_workflow: [["dispatched", "true when GitHub took the request"]],
    star: [["starred", "true when the repository is starred"]],
};

export function describeGithub(data: GithubData) {
    if (githubProblem(data)) return "Double-click to set up";
    const repo = parseRepo(data.repo);
    return `${operationInfo(data.operation).label}${repo ? ` · ${repo.owner}/${repo.repo}` : ""}`;
}

/* ---------------------------------- the trigger ---------------------------------- */

export type GithubEventKey = "push" | "issue_opened" | "issue_comment" | "pr_opened" | "pr_merged" | "release" | "star";

export const GITHUB_EVENTS: { value: GithubEventKey; label: string; hint: string; /** What to tick in GitHub's webhook page. */ github: string }[] = [
    { value: "push", label: "Code is pushed", hint: "Someone pushes commits to a branch", github: "Pushes" },
    { value: "issue_opened", label: "An issue is opened", hint: "A new issue is created", github: "Issues" },
    { value: "issue_comment", label: "A comment is added", hint: "Someone comments on an issue or pull request", github: "Issue comments" },
    { value: "pr_opened", label: "A pull request is opened", hint: "A pull request is opened or reopened", github: "Pull requests" },
    { value: "pr_merged", label: "A pull request is merged", hint: "A pull request is closed by merging it", github: "Pull requests" },
    { value: "release", label: "A release is published", hint: "A release goes live", github: "Releases" },
    { value: "star", label: "Someone stars the repository", hint: "A new star", github: "Watches" },
];

export type GithubTriggerData = {
    /** Which events start the workflow. Empty means every event GitHub sends. */
    events: GithubEventKey[];
    /** Push only: run for one branch ("main"). Empty means every branch. */
    branch: string;
};

export function toGithubTriggerData(raw: unknown): GithubTriggerData {
    const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const events = Array.isArray(data.events) ? data.events.filter((item): item is GithubEventKey => GITHUB_EVENTS.some((event) => event.value === item)) : [];
    return { events: [...new Set(events)], branch: text(data.branch).trim().replace(/^refs\/heads\//, "") };
}

export const describeGithubTrigger = (data: GithubTriggerData) =>
    data.events.length === 0 ? "On any GitHub event"
        : data.events.length === 1 ? `When ${GITHUB_EVENTS.find((event) => event.value === data.events[0])!.label.toLowerCase()}`
            : `On ${data.events.length} kinds of GitHub events`;

/** Every field of `github` that a run starts with. */
export const GITHUB_TRIGGER_FIELDS: [path: string, description: string][] = [
    ["event", "Which of the events above it was, like pr_merged"],
    ["action", "GitHub's own action word: opened, closed, created…"],
    ["repo", "The repository, as owner/name"],
    ["repoUrl", "A link to the repository"],
    ["sender", "The GitHub username that did it"],
    ["number", "The issue or pull request number"],
    ["title", "The issue, pull request or release title"],
    ["body", "The issue, comment, pull request or release text"],
    ["url", "A link to the issue, comment, pull request, release or push"],
    ["branch", "The branch (push), or the pull request's branch"],
    ["commits", "Pushed commits: each has id, message, author and url"],
    ["headMessage", "The newest pushed commit's message"],
    ["labels", "The issue or pull request's labels, as a list"],
    ["deliveryId", "GitHub's id for this delivery"],
];

const clip = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");
const name = (value: unknown) => (value && typeof value === "object" && typeof (value as { login?: unknown }).login === "string" ? (value as { login: string }).login : "");
type Json = Record<string, unknown>;
const obj = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? value as Json : {});

/**
 * What a GitHub delivery means, in the trigger's own words: its event key, or null when it is none of the
 * seven (a ping, a label change, an edit…). `type` is GitHub's X-GitHub-Event header.
 */
export function classifyGithubEvent(type: string, payload: unknown): GithubEventKey | null {
    const body = obj(payload);
    const action = typeof body.action === "string" ? body.action : "";
    switch (type) {
        case "push": return body.deleted === true ? null : "push";
        case "issues": return action === "opened" ? "issue_opened" : null;
        case "issue_comment": return action === "created" ? "issue_comment" : null;
        case "pull_request":
            if (action === "opened" || action === "reopened") return "pr_opened";
            return action === "closed" && obj(body.pull_request).merged === true ? "pr_merged" : null;
        case "release": return action === "published" ? "release" : null;
        case "star": return action === "created" ? "star" : null;
        default: return null;
    }
}

/** The part of a delivery a run starts with. Small on purpose: an Inngest event holds 256 KB, and a push can carry thousands of commits. */
export function slimGithubEvent(key: GithubEventKey, type: string, payload: unknown, deliveryId: string) {
    const body = obj(payload);
    const repo = obj(body.repository);
    const issue = obj(body.issue);
    const pull = obj(body.pull_request);
    const release = obj(body.release);
    const comment = obj(body.comment);
    const subject = Object.keys(pull).length ? pull : issue;
    const commits = (Array.isArray(body.commits) ? body.commits : []).slice(0, 20).map((item) => {
        const commit = obj(item);
        return { id: clip(commit.id, 40), message: clip(commit.message, 500), author: clip(obj(commit.author).username || obj(commit.author).name, 100), url: clip(commit.url, 300) };
    });
    const head = obj(body.head_commit);
    const labels = (Array.isArray(subject.labels) ? subject.labels : []).slice(0, 20).map((label) => clip(obj(label).name, 100)).filter(Boolean);
    return {
        event: key,
        eventType: type,
        action: clip(body.action, 40),
        repo: clip(repo.full_name, 200),
        repoUrl: clip(repo.html_url, 300),
        sender: name(body.sender),
        number: typeof subject.number === "number" ? subject.number : null,
        title: clip(subject.title ?? release.name ?? release.tag_name, 300),
        body: clip(comment.body ?? subject.body ?? release.body, 10_000),
        url: clip(comment.html_url ?? subject.html_url ?? release.html_url ?? body.compare, 300),
        branch: clip(body.ref, 200).replace(/^refs\/heads\//, "") || clip(obj(pull.head).ref, 200),
        commits,
        headMessage: clip(head.message, 500),
        labels,
        deliveryId: clip(deliveryId, 60),
    };
}

/** True when a push is for the branch the trigger was set to (or for any branch). */
export const pushMatchesBranch = (payload: unknown, branch: string) => !branch || clip(obj(payload).ref, 200).replace(/^refs\/heads\//, "") === branch;
