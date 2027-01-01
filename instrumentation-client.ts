// This file configures the initialization of Sentry on the client.
// The added config here will be used whenever a users loads a page in their browser.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs"
import { isKeeperPath } from "@/features/keeper/options"
import { isMoneyPath } from "@/features/money/options"

/** Secret Keeper or someone's money is on the screen. Nothing that is pressed or shown there goes into a report. */
const lookAway = () =>
  isKeeperPath(window.location.pathname) ||
  isMoneyPath(window.location.pathname)

Sentry.init({
  dsn: "https://b4123c116870ee09c89dabcdee2d1bad@o4512119528882176.ingest.de.sentry.io/4512119548346448",

  // Add optional integrations for additional features
  integrations: [
    // The page itself is left out of a recording with `data-sentry-block`. This is for what is written beside the
    // picture, like the names of buttons that were pressed.
    Sentry.replayIntegration({
      beforeAddRecordingEvent: (event) => (lookAway() ? null : event),
    }),
  ],
  beforeBreadcrumb: (crumb) =>
    lookAway() && /^(ui|console)/.test(crumb.category ?? "") ? null : crumb,

  // Define how likely traces are sampled. Adjust this value in production, or use tracesSampler for greater control.
  tracesSampleRate: 1,

  // Define how likely Replay events are sampled.
  // This sets the sample rate to be 10%. You may want this to be 100% while
  // in development and sample at a lower rate in production
  replaysSessionSampleRate: 0.1,

  // Define how likely Replay events are sampled when an error occurs.
  replaysOnErrorSampleRate: 1.0,

  dataCollection: {
    // To disable sending user data and HTTP bodies, uncomment the lines below. For more info visit:
    // https://docs.sentry.io/platforms/javascript/guides/nextjs/configuration/options/#dataCollection
    // userInfo: false,
    // httpBodies: [],
  },
})

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart
