import { WorkflowsContainer, WorkflowsError, WorkflowsList, WorkflowsLoading } from '@/features/workflows/components/workflows'
import { workflowsParamsLoader } from '@/features/workflows/server/params-loader'
import { prefetchWorkflows } from '@/features/workflows/server/prefetch'
import { focusOf } from '@/features/welcome/server/focus'
import { requirePage } from '@/lib/page-access'
import { HydrateClient } from '@/trpc/server'
import { redirect } from 'next/navigation'
import { SearchParams } from 'nuqs/server'
import { Suspense } from 'react'
import { ErrorBoundary } from "react-error-boundary"
import type { Metadata } from "next"

export const metadata: Metadata = { title: "Workflows" }

type Props = {
  searchParams: Promise<SearchParams>
}

const WorkFlows = async ({ searchParams }: Props) => {

  const { user } = await requirePage("/workflows")

  // Everyone used to start here, and accounts from then still do. They are asked what they came for once too, but not
  // in the middle of something, such as a search.
  const isPlain = Object.keys(await searchParams).length === 0
  if (isPlain && !await focusOf(user.id)) redirect("/welcome")

  const params = await workflowsParamsLoader(searchParams)

  prefetchWorkflows(params);

 

  return (
    <HydrateClient>
      <WorkflowsContainer>
        <ErrorBoundary fallback={<WorkflowsError />}>
          <Suspense fallback={<WorkflowsLoading />}>
            <WorkflowsList />
          </Suspense>
        </ErrorBoundary>
      </WorkflowsContainer>
    </HydrateClient>
  )
}

export default WorkFlows