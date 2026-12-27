import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { requirePage } from "@/lib/page-access"
import { getCareerPage } from "@/features/career/server/overview"
import { careerIsEmpty } from "@/features/career/profile"
import { CareerWorkspace } from "./career-workspace"
import type { Metadata } from "next"

export const metadata: Metadata = { title: "Career profile" }

export default async function CareerProfilePage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const session = await requirePage("/campaigns/jobs/profile")
  const [{ career, resume, credentials, profilePublic }, { tab }] = await Promise.all([getCareerPage(session.user.id), searchParams])
  // Someone with nothing saved starts on their details; everyone else starts on the answers.
  const start = tab === "details" || tab === "answer" ? tab : careerIsEmpty(career) ? "details" : "answer"

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      <Link
        href="/campaigns/jobs"
        className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Job Search Campaign
      </Link>

      <header>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Career profile</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Keep your experience, education and skills in one place. Paste a question from a job portal, such as
          “What makes you a great fit for this role?”, and the AI answers it from your details.
        </p>
      </header>

      <CareerWorkspace
        userId={session.user.id}
        saved={career}
        resume={resume ?? undefined}
        credentials={credentials}
        profilePublic={profilePublic}
        start={start}
      />
    </div>
  )
}
