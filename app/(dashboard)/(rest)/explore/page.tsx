import type { Metadata } from "next"
import { createLoader, type SearchParams } from "nuqs/server"
import { Suspense } from "react"
import { ErrorBoundary } from "react-error-boundary"
import { ExploreContainer, ExploreError, ExploreList, ExploreLoading } from "@/features/explore/components/explore"
import { exploreParams } from "@/features/explore/params"
import { requirePage } from "@/lib/page-access"
import { HydrateClient, prefetch, trpc } from "@/trpc/server"

export const metadata: Metadata = { title: "Explore" }

const loadExploreParams = createLoader(exploreParams)

type Props = { searchParams: Promise<SearchParams> }

export default async function ExplorePage({ searchParams }: Props) {
    await requirePage("/explore")
    const params = await loadExploreParams(searchParams)
    prefetch(trpc.explore.list.queryOptions(params))
    prefetch(trpc.explore.tags.queryOptions())

    return (
        <HydrateClient>
            <ExploreContainer>
                <ErrorBoundary fallback={<ExploreError />}>
                    <Suspense fallback={<ExploreLoading />}>
                        <ExploreList />
                    </Suspense>
                </ErrorBoundary>
            </ExploreContainer>
        </HydrateClient>
    )
}
