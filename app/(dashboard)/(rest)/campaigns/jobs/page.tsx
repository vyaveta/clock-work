import Link from "next/link"
import { WhenOpen } from "@/features/sidebar/components/sidebar-context"
import { ArrowUpRight, IdCard, MailCheck, Workflow } from "lucide-react"
import { Button } from "@/components/ui/button"
import { requirePage } from "@/lib/page-access"
import { getCampaignOverview } from "@/features/campaigns/server/overview"
import { getEmailQueue } from "@/features/campaigns/server/queue"
import { getReplyTracker } from "@/features/campaigns/server/reply-watch"
import { getSendStatus } from "@/features/campaigns/server/send-guard"
import { emptyQueue } from "@/features/campaigns/queue"
import type { CampaignCredential } from "@/features/campaigns/types"
import { MANUAL_SOURCE } from "@/features/campaigns/manual-job"
import { AddJob } from "./add-job"
import { CampaignBoard } from "./campaign-board"
import { EmailQueue } from "./email-queue"
import { ResumeUpload } from "./resume-upload"
import { ProfileCard } from "./email-settings"
import { ReplyTracker } from "./reply-tracker"
import { SendingStatus } from "./sending-status"
import type { Metadata } from "next"

export const metadata: Metadata = { title: "Job campaign" }

function Stat({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    <div className="px-5 py-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value.toLocaleString()}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
    </div>
  )
}

export default async function JobSearchCampaignPage() {
  const session = await requirePage("/campaigns/jobs")
  const [overview, sending, queue, replies] = await Promise.all([
    getCampaignOverview(session.user.id),
    getSendStatus(session.user.id),
    // An extra on this page, so a failure to read it must not take the whole page down.
    getEmailQueue(session.user.id).catch((error) => {
      console.error("Could not read the email queue", error)
      return emptyQueue()
    }),
    getReplyTracker(session.user.id).catch((error) => {
      console.error("Could not read the reply tracker", error)
      return null
    }),
  ])
  const { jobs, workflows, resume, draftsWaiting } = overview
  const count = (...stages: string[]) => jobs.filter((job) => stages.includes(job.stage)).length
  const interviews = count("interview")
  const credentials = overview.credentials as CampaignCredential[]
  const byHand = jobs.some((job) => job.source === MANUAL_SOURCE)

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Job Search Campaign</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Jobs found by your Job Search workflows, or added by you. Pick the ones you like, let AI write each
            email from your resume, review the drafts, then send. Found a post with its HR email? Press Add a job.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <AddJob credentials={credentials} resumeName={resume?.fileName ?? null} profile={overview.profile} />
          <WhenOpen page="/campaigns/jobs/profile">
            <Button variant="outline" asChild>
              <Link href="/campaigns/jobs/profile"><IdCard className="size-4" />Career profile</Link>
            </Button>
          </WhenOpen>
          <WhenOpen page="/workflows">
            <Button variant="outline" asChild>
              <Link href="/workflows"><Workflow className="size-4" />Workflows</Link>
            </Button>
          </WhenOpen>
          <WhenOpen page="/campaigns/jobs/prepared">
            <Button variant={draftsWaiting ? "default" : "outline"} asChild>
              <Link href="/campaigns/jobs/prepared">
                <MailCheck className="size-4" />Review drafts{draftsWaiting ? ` (${draftsWaiting})` : ""}
              </Link>
            </Button>
          </WhenOpen>
        </div>
      </header>

      <section className="grid divide-y rounded-xl border bg-card sm:grid-cols-3 sm:divide-y-0 xl:grid-cols-6 xl:divide-x">
        <Stat label="Jobs found" value={jobs.length} hint={overview.truncated ? "Latest 1,000 shown" : byHand ? "From your workflows and added by you" : "From your workflows"} />
        <Stat label="With an HR email" value={jobs.filter((job) => job.contacts.length).length} hint="Can be contacted" />
        <Stat label="Drafts to review" value={draftsWaiting} hint="Written, not sent" />
        <Stat label="Sent" value={jobs.filter((job) => job.mail || job.stage === "sent").length} hint="Emailed with your resume" />
        <Stat
          label="Answers"
          value={count("interview", "replied", "rejected")}
          hint={interviews ? `${interviews} interview${interviews === 1 ? "" : "s"}` : replies?.on ? "Found in your Gmail" : "Turn on the reply tracker below"}
        />
        <Stat label="Failed" value={count("failed")} hint="Open the job to see why" />
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <ProfileCard profile={overview.profile} />
        <div className="rounded-xl border bg-card p-4">
          <p className="text-sm font-medium">Resume</p>
          <p className="mb-3 text-xs text-muted-foreground">The AI writes from it, and it is attached to every email you send.</p>
          <ResumeUpload existing={resume ?? undefined} />
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-sm font-medium">Job sources</p>
          <p className="mb-3 text-xs text-muted-foreground">Workflows with a Job Search or Find HR Emails node (saved to MongoDB).</p>
          {workflows.length ? (
            <div className="flex flex-wrap gap-2">
              {workflows.map((workflow) => (
                <Link key={workflow.id} href={`/workflows/${workflow.id}`} className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs transition-colors hover:bg-muted">
                  {workflow.name}<ArrowUpRight className="size-3 text-muted-foreground" />
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">None yet. Add a Job Search node to a workflow and run it.</p>
          )}
        </div>
      </section>

      <SendingStatus status={sending} />

      {replies && <ReplyTracker tracker={replies} />}

      <EmailQueue queue={queue} />

      <CampaignBoard jobs={jobs} credentials={credentials} hasResume={Boolean(resume)} profile={overview.profile} />
    </div>
  )
}
