import { Editor, EditorError, EditorLoading } from "@/features/editor/components/editor";
import { EditorHeader } from "@/features/editor/components/editor-header";
import { prefetchWorkflowById } from "@/features/workflows/server/prefetch";
import { requirePage } from "@/lib/page-access";
import { HydrateClient, getQueryClient, trpc } from "@/trpc/server";
import type { Metadata } from "next";
import { Suspense } from "react";
import { ErrorBoundary } from "react-error-boundary";

interface PageProps {
  params: Promise<{
    workflow_id: string;
  }>
}

/**
 * The tab carries the workflow's name, so several open workflows can be told apart. It reads the workflow
 * through the same query client as the page below (one per request), so the database is asked once.
 */
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { workflow_id } = await params
  try {
    const workflow = await getQueryClient().fetchQuery(trpc.workflows.getOne.queryOptions({ id: workflow_id }))
    return { title: workflow.name || "Workflow" }
  } catch {
    // Not signed in, or not this person's workflow: the page itself deals with that.
    return { title: "Workflow" }
  }
}

const WorkflowId = async ({ params }: PageProps) => {

  await requirePage("/workflows")

  const { workflow_id } = await params
  await prefetchWorkflowById(workflow_id)

  return (
    <HydrateClient>
      <ErrorBoundary fallback={<EditorError />}>
        <Suspense fallback={<EditorLoading />}>
        <EditorHeader workflowId={workflow_id} />
          <main className="flex-1">
            <Editor workflowId={workflow_id} />
          </main>
        </Suspense>
      </ErrorBoundary>
    </HydrateClient>
  )
}

export default WorkflowId