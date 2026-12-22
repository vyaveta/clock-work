/** Waiting for the job search computer: run with `npm run test:scraper`. Inngest's step tools are stood in for. */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { StepTools } from "@/features/executions/types";
import { StepMeter, scopeStep } from "@/inngest/step-scope";
import { WAIT_HOURS, searchOnWorker, waitTimes, type Patience } from "./worker-client";

const minute = 60_000;
const start = 1_700_000_000_000;
const input = { title: "Developer", location: "", freshness: "all" as const, sources: ["shine" as const] };

/** Step tools where the worker answers from the `answersOn`th time it is asked (never, without one). */
function fakeSteps(answersOn = Infinity) {
  const done: string[] = [];
  const sleeps: number[] = [];
  let asked = 0;
  const step = {
    run: async (id: string, work: () => unknown) => id.includes("-from-") ? start : work(),
    sleepUntil: async (id: string, at: Date) => { done.push(id); sleeps.push((at.getTime() - start) / minute); },
    invoke: async (id: string) => {
      done.push(id);
      if (!id.includes("-ping-")) return { outcomes: [{ source: "shine", jobs: [] }] };
      if (++asked < answersOn) throw new Error("timed out");
      return { ok: true };
    },
  } as unknown as StepTools;
  return { step, done, sleeps };
}

function patient(hours = WAIT_HOURS, resume: Patience["resume"] = async () => {}) {
  const told: string[] = [];
  const patience: Patience = { until: start + hours * 60 * minute, tell: async (stage) => { told.push(stage); }, resume };
  return { patience, told };
}

test("the worker is looked for every 10 minutes for an hour, then every half hour, until the time is up", () => {
  const times = waitTimes(start, start + 12 * 60 * minute).map((at) => (at - start) / minute);
  assert.equal(times.length, 28);
  assert.deepEqual(times.slice(0, 8), [10, 20, 30, 40, 50, 60, 90, 120]);
  assert.equal(times.at(-1), 720);
  assert.deepEqual(waitTimes(start, start + 4 * minute), [start + 4 * minute]);
  assert.deepEqual(waitTimes(start, start), []);
  assert.deepEqual(waitTimes(start, 0), []);
});

test("a running worker is used at once, with no alert", async () => {
  const { step, sleeps } = fakeSteps(1);
  const { patience, told } = patient();
  const [outcome] = await searchOnWorker(step, "n1", input, patience);
  assert.equal(outcome.error, undefined);
  assert.deepEqual([told, sleeps], [[], []]);
});

test("a run from the Run button says the worker is off and doesn't wait", async () => {
  const { step, sleeps } = fakeSteps();
  const [outcome] = await searchOnWorker(step, "n1", input);
  assert.match(outcome.error!, /needs the job search worker, which is not running/);
  assert.deepEqual(sleeps, []);
});

test("a triggered run waits, tells once, and searches when the worker is back", async () => {
  const { step, sleeps, done } = fakeSteps(4);
  let resumed = 0;
  const { patience, told } = patient(WAIT_HOURS, async () => { resumed++; });
  const [outcome] = await searchOnWorker(step, "n1", input, patience);
  assert.equal(outcome.error, undefined);
  assert.deepEqual(told, ["waiting"]);
  assert.deepEqual(sleeps, [10, 20, 30]);
  assert.equal(resumed, 1);
  assert.equal(done.at(-1), "job-scraper-worker-search-n1");
  assert.equal(new Set(done).size, done.length, "every step needs an id of its own");
});

test("a worker that never comes back is given up on after the whole wait", async () => {
  const { step, sleeps, done } = fakeSteps();
  const { patience, told } = patient();
  const [outcome] = await searchOnWorker(step, "n1", input, patience);
  assert.match(outcome.error!, /did not come back in time/);
  assert.deepEqual(told, ["waiting", "skipped"]);
  assert.equal(sleeps.length, 28);
  assert.ok(!done.includes("job-scraper-worker-search-n1"));
});

test("a step set to skip, or a time already past, tells without waiting", async () => {
  const { step, sleeps } = fakeSteps();
  const { patience, told } = patient(0);
  const [outcome] = await searchOnWorker(step, "n1", input, patience);
  assert.match(outcome.error!, /is not running/);
  assert.deepEqual([told, sleeps], [["skipped"], []]);
});

test("a run that should not carry on after its wait stops before searching", async () => {
  const { step, done } = fakeSteps(2);
  const { patience } = patient(WAIT_HOURS, async () => { throw new Error("workflow deleted"); });
  await assert.rejects(searchOnWorker(step, "n1", input, patience), /workflow deleted/);
  assert.ok(!done.includes("job-scraper-worker-search-n1"));
});

test("waiting steps are counted apart, so a loop doesn't expect them of every item", async () => {
  const meter = new StepMeter();
  const { step } = fakeSteps(3);
  const item = scopeStep(scopeStep(step, { meter }), { prefix: "loop:1:" });
  await searchOnWorker(item, "n1", input, patient().patience);
  // First ping and the search are what an item normally takes; "from", two sleeps and two pings are waiting.
  assert.deepEqual([meter.total, meter.waits], [7, 5]);
});
