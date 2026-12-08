import { Atkinson_Hyperlegible_Next, Geist, Geist_Mono, IBM_Plex_Sans, Inter, Plus_Jakarta_Sans } from "next/font/google"

import "./globals.css"
import { ThemeProvider } from "@/components/theme-provider"
import { cn } from "@/lib/utils";
import { preferencesScript } from "@/lib/preferences";
import { TRPCReactProvider } from "@/trpc/client";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { NuqsAdapter } from "nuqs/adapters/next/app"
import { Provider } from "jotai";

// The default font. The others are choices in Settings: not preloaded, so a browser only
// downloads one after it's picked (or when the Settings page shows them).
const geistSans = Geist({ subsets: ['latin'], variable: '--font-geist' })
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', preload: false })
const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-jakarta', preload: false })
const plex = IBM_Plex_Sans({ subsets: ['latin'], variable: '--font-plex', preload: false })
const atkinson = Atkinson_Hyperlegible_Next({ subsets: ['latin'], variable: '--font-atkinson', preload: false })

const fontMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
})

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(
        "antialiased font-sans",
        geistSans.variable, inter.variable, jakarta.variable, plex.variable, atkinson.variable, fontMono.variable,
      )}
    >
      <head>
        {/* Applies the saved font, accent, text size and motion settings before the first paint. */}
        <script dangerouslySetInnerHTML={{ __html: preferencesScript }} />
      </head>
      <body suppressHydrationWarning>
        <TRPCReactProvider>
          <NuqsAdapter>
            <ThemeProvider>
              <TooltipProvider>
                <Provider>
                  {children}
                  <Toaster />
                </Provider>
              </TooltipProvider>
            </ThemeProvider>
          </NuqsAdapter>
        </TRPCReactProvider>
      </body>
    </html>
  )
}
