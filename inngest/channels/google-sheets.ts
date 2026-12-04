import { realtime, staticSchema } from "inngest";

export const googleSheetsChannel = realtime.channel({
  name: ({ name }: { name: string }) => `google-sheets-execution:${name}`,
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
