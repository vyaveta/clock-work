// This file configures the initialization of Sentry for edge features (middleware, edge routes, and so on).
// The config you add here will be used whenever one of the edge features is loaded.
// Note that this config is unrelated to the Vercel Edge Runtime and is also required when running locally.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs"
import { COLLECTED, withoutKeys } from "./lib/sentry-report"

Sentry.init({
  dsn: "https://b4123c116870ee09c89dabcdee2d1bad@o4512119528882176.ingest.de.sentry.io/4512119548346448",

  // Define how likely traces are sampled. Adjust this value in production, or use tracesSampler for greater control.
  tracesSampleRate: 1,

  beforeSend: withoutKeys,
  beforeSendTransaction: withoutKeys,

  dataCollection: {
    ...COLLECTED,
    // To disable sending user data and HTTP bodies, uncomment the lines below. For more info visit:
    // https://docs.sentry.io/platforms/javascript/guides/nextjs/configuration/options/#dataCollection
    // userInfo: false,
    // httpBodies: [],
  },
})
