import Handlebars from "handlebars"
import { NonRetriableError } from "inngest"
import { withNodeStatus } from "@/features/executions/lib/node-status"
import type { NodeExecutor, NodeExecutorParams, WorkflowContext } from "@/features/executions/types"
import { errorText } from "@/features/meta/server/template"
import { buildGithubRequest, callGithub, loadGithubToken, readGithubResult } from "@/features/github/server/api"
import { githubProblem, operationInfo, toGithubData, type GithubData } from "@/features/github/config"

type Params = NodeExecutorParams<Partial<GithubData>>

/** Fills {{variables}} from earlier steps. Text is not HTML-escaped: GitHub shows it as Markdown. */
function render(template: string, context: WorkflowContext) {
    if (!template) return ""
    try {
        return Handlebars.compile(template, { noEscape: true })(context).trim()
    } catch (error) {
        throw new NonRetriableError(`GitHub: A {{variable}} in the step could not be read (${errorText(error, "unknown error")}).`, { cause: error })
    }
}

/**
 * GitHub: one action on a repository, with the person's own token. The request is built and checked before
 * anything is sent. A change is asked for once: when GitHub does not answer, it may have been made, so the step
 * stops and says so instead of making it twice. See documentation/GITHUB_NODES.md.
 */
export const githubExecutor: NodeExecutor<Partial<GithubData>> = (params) =>
    withNodeStatus(params.step, params.nodeId, "The GitHub step failed", () => run(params))

async function run({ data, nodeId, workflowId, context, step, report }: Params) {
    const config = toGithubData(data)
    const problem = githubProblem(config)
    if (problem) throw new NonRetriableError(`GitHub: ${problem.message}`)

    // The body keeps its line breaks; every other setting is one line.
    const rendered = {
        repo: render(config.repo, context), issueNumber: render(config.issueNumber, context), title: render(config.title, context),
        body: config.body ? Handlebars.compile(config.body, { noEscape: true })(context) : "", labels: render(config.labels, context),
        assignees: render(config.assignees, context), limit: render(config.limit, context), path: render(config.path, context),
        ref: render(config.ref, context), tag: render(config.tag, context), workflow: render(config.workflow, context),
    }
    const request = buildGithubRequest(config, rendered)

    // Recorded before sending, so a failed call still shows what was asked.
    report?.({
        input: {
            action: operationInfo(config.operation).label,
            repository: rendered.repo,
            ...Object.fromEntries(Object.entries({ issue: rendered.issueNumber, title: rendered.title, labels: rendered.labels, assignees: rendered.assignees, path: rendered.path, tag: rendered.tag }).filter(([, value]) => value)),
        },
    })

    // The token is read inside the step and never returned from it: what a step returns is kept by Inngest.
    const result = await step.run(`github-${nodeId}`, async () => {
        const token = await loadGithubToken(workflowId, config.credentialId)
        return readGithubResult(config, await callGithub(token, request))
    })
    return { ...context, [config.variableName]: result }
}
