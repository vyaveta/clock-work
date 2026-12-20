import SignupForm from "@/features/auth/components/signup-form"
import { getRedirectErrorMessage } from "@/features/auth/lib/auth-error-message"
import { getSignupStatus } from "@/lib/account-policy"
import { requireUnauth } from "@/lib/auth-utils"
import type { Metadata } from "next"

export const metadata: Metadata = { title: "Create your account" }

type Props = {
  searchParams: Promise<{ error?: string | string[] }>
}

const Signup = async ({ searchParams }: Props) => {

  await requireUnauth()
  const [{ error }, status] = await Promise.all([searchParams, getSignupStatus()])

  return (
    <SignupForm
      closed={!status.open}
      initialError={getRedirectErrorMessage(error, "We couldn’t sign you up with Google. Please try again.")}
    />
  )
}

export default Signup
