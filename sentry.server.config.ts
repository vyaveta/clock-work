import { vercelAIIntegration } from "@sentry/nextjs";
import { KEEPER_API } from "./features/keeper/options";
import { COLLECTED, withoutKeys } from "./lib/sentry-report";

// Import with `import * as Sentry from "@sentry/nextjs"` if you are using ESM
const Sentry = require("@sentry/nextjs");

Sentry.init({
  dsn: "https://b4123c116870ee09c89dabcdee2d1bad@o4512119528882176.ingest.de.sentry.io/4512119548346448",
  // Tracing must be enabled for agent monitoring to work
  tracesSampleRate: 1.0,
  integrations: [
    vercelAIIntegration(),
    // In place of the one that Sentry adds for Next.js, with the same first setting. What goes to Secret Keeper is
    // locked already, but what proves the answers to its questions must not be kept anywhere else.
    Sentry.httpIntegration({
      disableIncomingRequestSpans: true,
      ignoreIncomingRequestBody: (url: string) => url.includes(KEEPER_API),
    }),
  ],
  // And once more, for whatever else puts the body of a request in a report.
  beforeSend: withoutKeys,
  beforeSendTransaction: withoutKeys,
  dataCollection: {
    ...COLLECTED,
    // Control data collection of LLMs and tools.
    // For more info visit: https://docs.sentry.io/platforms/javascript/data-management/data-collected/
    // genAI: { inputs: false, outputs: false },
  },
});