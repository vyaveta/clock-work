import LoginForm from "@/features/auth/components/signin"
import { getRedirectErrorMessage } from "@/features/auth/lib/auth-error-message"
import { requireUnauth } from "@/lib/auth-utils"
import type { Metadata } from "next"

export const metadata: Metadata = { title: "Sign in" }

type Props = {
  searchParams: Promise<{ error?: string | string[] }>
}

const Login = async ({ searchParams }: Props) => {

  await requireUnauth()
  const { error } = await searchParams

  return (
    <LoginForm
      initialError={getRedirectErrorMessage(error, "We couldn’t sign you in with Google. Please try again.")}
      // Someone without an account tried Google here while sign-ups are closed.
      offerWaitlist={error === "SIGNUPS_CLOSED"}
    />
  )
}

export default Login
