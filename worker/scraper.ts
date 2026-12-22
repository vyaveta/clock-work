/**
 * The Job Scraper's browser worker. It runs on your computer and takes searches from the app through Inngest.
 *
 *   npm run scraper       against Inngest Cloud, with INNGEST_SIGNING_KEY in .env.scraper
 *   npm run scraper:dev   against the local Inngest dev server
 *
 * See documentation/JOB_SCRAPER.md.
 */
import { existsSync } from "node:fs";
import { Inngest } from "inngest";
import { connect } from "inngest/connect";
import { workerAppId } from "@/features/executions/components/job-scraper/worker-contract";
import { createBrowserPool } from "./browser";
import { createScraperFunctions } from "./functions";
import { log } from "./log";

// Only the worker's own settings file; the app's .env is not read.
if (existsSync(".env.scraper")) process.loadEnvFile(".env.scraper");
if (process.argv.includes("--dev")) process.env.INNGEST_DEV ||= "1";

if (!process.env.INNGEST_DEV && !process.env.INNGEST_SIGNING_KEY) {
  console.error("Add INNGEST_SIGNING_KEY to .env.scraper, or run npm run scraper:dev to use the local Inngest dev server.");
  process.exit(1);
}

const pool = createBrowserPool({ log });
try {
  const version = await pool.check();
  const inngest = new Inngest({ id: workerAppId });
  const connection = await connect({
    apps: [{ client: inngest, functions: createScraperFunctions(inngest, pool, log) }],
    // A fixed name: the default would be this computer's.
    instanceId: "job-scraper",
    maxWorkerConcurrency: 8,
    handleShutdownSignals: ["SIGINT", "SIGTERM"],
  });
  log("worker.ready", { browser: version, state: connection.state });
  await connection.closed;
  log("worker.stopped");
} finally {
  await pool.close();
}
