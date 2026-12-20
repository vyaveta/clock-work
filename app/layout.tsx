import type { Metadata, Viewport } from "next"
import { Atkinson_Hyperlegible_Next, Geist, Geist_Mono, IBM_Plex_Sans, Inter, Plus_Jakarta_Sans } from "next/font/google"

import "./globals.css"
import { APP_DESCRIPTION, APP_NAME, APP_TAGLINE, siteUrl } from "@/config/site"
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

/*
 * What browsers, search engines and chat apps show for the app. Pages add their own name in front
 * ("Billing · Clock Work"); the rest comes from here. The tab icon, the home screen icon and the share
 * image are the files next to this one (icon.svg, favicon.ico, apple-icon.png, opengraph-image.png and
 * twitter-image.png), and manifest.ts describes the installed app. Documented in documentation/APP_METADATA.md.
 */
export const metadata: Metadata = {
  metadataBase: siteUrl(),
  applicationName: APP_NAME,
  title: { default: `${APP_NAME} · ${APP_TAGLINE}`, template: `%s · ${APP_NAME}` },
  description: APP_DESCRIPTION,
  keywords: ["workflow automation", "no-code automation", "visual workflow builder", "AI workflows", "background jobs"],
  category: "productivity",
  openGraph: {
    type: "website",
    siteName: APP_NAME,
    title: `${APP_NAME} · ${APP_TAGLINE}`,
    description: APP_DESCRIPTION,
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: `${APP_NAME} · ${APP_TAGLINE}`,
    description: APP_DESCRIPTION,
  },
  appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: "default" },
  // Stops phones turning numbers in tables and logs into phone links.
  formatDetection: { telephone: false, email: false, address: false },
}

// The colour of the browser's own bar on phones: the page's background, light or dark.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f8f3" },
    { media: "(prefers-color-scheme: dark)", color: "#161814" },
  ],
}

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
