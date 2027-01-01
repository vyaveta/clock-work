import { withSentryConfig } from "@sentry/nextjs"
import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        // The program for people's own computers (documentation/MY_COMPUTER.md). Whichever version is asked for, the
        // current one is given: a command that was copied before an update keeps working.
        source: "/computer/:version([a-z0-9]+).tgz",
        destination: "/computer/program.tgz",
      },
    ]
  },
  async headers() {
    return [
      {
        // The service worker for push notifications (see documentation/NOTIFICATIONS.md). Browsers check it
        // for changes on their own; this keeps a cache from holding on to an old copy, and limits what it may load.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ]
  },
  allowedDevOrigins:  ['interartistic-clement-superadorn.ngrok-free.dev'],
  // The JavaScript engine of the Code node stays out of the bundle. Minified, it is a file Node can't read, and
  // every Code step fails in a production build, though not in development (documentation/CODE_NODE.md).
  serverExternalPackages: ["quickjs-emscripten-core", "@jitl/quickjs-singlefile-mjs-release-sync"],
  // So it is read from disk while running. This makes sure its files are on the deployed server.
  outputFileTracingIncludes: {
    // The admins' Documentation page reads these from disk as well.
    "/admin/documentation": ["./documentation/*.md", "./README.md"],
    "/admin/documentation/**/*": ["./documentation/*.md", "./README.md"],
    ...Object.fromEntries(["/api/inngest", "/api/trpc/**/*"].map((route) => [route, [
    "./features/executions/components/code/sandbox-worker.mjs",
    "./node_modules/quickjs-emscripten-core/**/*",
    "./node_modules/@jitl/quickjs-singlefile-mjs-release-sync/**/*",
    "./node_modules/@jitl/quickjs-ffi-types/**/*",
    ]])),
  },
}

export default withSentryConfig(nextConfig, {
  // For all available options, see:
  // https://www.npmjs.com/package/@sentry/webpack-plugin#options

  org: "adwaith-cu",

  project: "clock-work",

  // Only print logs for uploading source maps in CI
  silent: !process.env.CI,

  // For all available options, see:
  // https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/

  // Upload a larger set of source maps for prettier stack traces (increases build time)
  widenClientFileUpload: true,

  // Uncomment to route browser requests to Sentry through a Next.js rewrite to circumvent ad-blockers.
  // This can increase your server load as well as your hosting bill.
  // Note: Check that the configured route will not match with your Next.js middleware, otherwise reporting of client-
  // side errors will fail.
  // tunnelRoute: "/monitoring",

  webpack: {
    // Enables automatic instrumentation of Vercel Cron Monitors. (Does not yet work with App Router route handlers.)
    // See the following for more information:
    // https://docs.sentry.io/product/crons/
    // https://vercel.com/docs/cron-jobs
    automaticVercelMonitors: true,

    // Tree-shaking options for reducing bundle size
    treeshake: {
      // Automatically tree-shake Sentry logger statements to reduce bundle size
      removeDebugLogging: true,
    },
  },
})
