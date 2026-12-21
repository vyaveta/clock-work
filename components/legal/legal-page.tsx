import Image from "next/image"
import Link from "next/link"
import type { ReactNode } from "react"
import { CONTACT_EMAIL, LEGAL_UPDATED } from "@/config/legal"

/** The frame of the public policy pages: logo, title, date, the text, and links to the other policy. */
export function LegalPage({ title, intro, children, other }: { title: string; intro: string; children: ReactNode; other: { href: string; label: string } }) {
  return (
    <div className="min-h-svh bg-muted/40">
      <header className="border-b bg-background">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
          <Link href="/" aria-label="Clock Work home">
            <Image src="/logos/full-logo.svg" alt="Clock Work" width={120} height={50} priority />
          </Link>
          <nav className="flex gap-4 text-sm text-muted-foreground" aria-label="Legal">
            <Link href="/privacy" className="hover:text-foreground hover:underline">Privacy Policy</Link>
            <Link href="/terms" className="hover:text-foreground hover:underline">Terms of Service</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-6 py-10">
        <article className="space-y-8 rounded-2xl border bg-background p-6 shadow-sm sm:p-10">
          <div className="space-y-2">
            <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
            <p className="text-sm text-muted-foreground">Last updated: {LEGAL_UPDATED}</p>
            <p className="pt-2 leading-7">{intro}</p>
          </div>
          {children}
        </article>
        <p className="mt-6 text-center text-sm text-muted-foreground">
          <Link href={other.href} className="underline">{other.label}</Link>
          {" · "}
          <Link href="/" className="underline">Back to Clock Work</Link>
        </p>
      </main>
    </div>
  )
}

export function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-6 space-y-3">
      <h2 className="text-xl font-semibold">{title}</h2>
      <div className="space-y-3 leading-7 text-foreground/90">{children}</div>
    </section>
  )
}

export function List({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-1.5 pl-6">{children}</ul>
}

/** How to reach us: an email when the deployment sets one, and always the Feedback page in the app. */
export function ContactLine() {
  return (
    <p>
      {CONTACT_EMAIL ? (
        <>
          Email <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>, or use
        </>
      ) : (
        <>Use</>
      )}{" "}
      the <Link className="underline" href="/feedback">Feedback page</Link> inside Clock Work (after you sign in).
    </p>
  )
}
