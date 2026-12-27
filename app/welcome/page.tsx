import type { Metadata } from "next"
import Image from "next/image"
import { redirect } from "next/navigation"
import { WelcomeForm } from "@/features/welcome/components/welcome-form"
import { sidebarOf } from "@/features/sidebar/server/sidebar"
import { openFocuses } from "@/features/welcome/lib/focus"
import { requireAuth } from "@/lib/auth-utils"

export const metadata: Metadata = { title: "Welcome" }

/** Asked once, after the first sign-in. From then on the answer is changed in Settings. */
export default async function WelcomePage() {
  const { user } = await requireAuth()
  const { focus, home, isAdmin, hidden } = await sidebarOf(user.id)
  if (focus) redirect(home)
  return (
    <main className="flex min-h-svh items-center justify-center bg-muted p-4 py-10 md:p-10">
      <div className="flex w-full max-w-lg flex-col gap-8">
        {/* The name as text, as the lettering in the full logo is black and can't be read in the dark. */}
        <p className="flex items-center gap-2 self-center text-lg font-semibold tracking-tight">
          <Image
            src="/logos/logo-mark.svg"
            alt=""
            width={27}
            height={24}
            priority
          />
          Clock Work
        </p>
        <header className="space-y-2 text-center">
          <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
            What brings you to Clock Work?
          </h1>
          <p className="text-sm text-balance text-muted-foreground sm:text-base">
            We&apos;ll put it first and keep the rest close by. You can change
            it in Settings at any time.
          </p>
        </header>
        <WelcomeForm choices={openFocuses(isAdmin ? [] : hidden)} />
      </div>
    </main>
  )
}
