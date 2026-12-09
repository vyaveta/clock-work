import { realtime, staticSchema } from "inngest";

/** One channel per node: `name` is the node's id. */
export const schedulerTriggerChannel = realtime.channel({
  name: ({ name }: { name: string }) => `scheduler-trigger-execution:${name}`,
  topics: {
    status: {
      schema: staticSchema<{
        nodeId: string;
        status: "loading" | "success" | "error";
        error?: string;
      }>(),
    },
  },
});
