import Image from 'next/image'
import Link from 'next/link'
import React from 'react'

const layout = ({children}: {children: React.ReactNode}) => {
  return (
    <div className="flex bg-muted min-h-svh items-center justify-center p-6 md:p-10">
      <div className="w-full max-w-sm flex flex-col gap-6">
        <Link href={"/"} prefetch={false} className="flex items-center gap-2 self-center font-medium">
          <Image src="/logos/full-logo.svg" alt="clock-work" width={120} height={50} />
        </Link>
        {children}
        <p className="text-balance text-center text-xs text-muted-foreground">
          By continuing you agree to our{" "}
          <Link href="/terms" className="underline underline-offset-4 hover:text-foreground">Terms of Service</Link> and{" "}
          <Link href="/privacy" className="underline underline-offset-4 hover:text-foreground">Privacy Policy</Link>.
        </p>
      </div>
    </div>
  )
}

export default layout