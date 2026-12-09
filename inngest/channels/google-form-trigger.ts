// inngest/channels/http-request.ts
import { realtime, staticSchema } from "inngest";

/** One channel per node: `name` is the node's id. */
export const googleFormTriggerChannel = realtime.channel({
  name: ({ name }: { name: string }) =>
    `google-form-trigger-execution:${name}`,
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