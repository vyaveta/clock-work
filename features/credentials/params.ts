import { workflowsParams } from "@/features/workflows/params";

/** Search and paging, as on the workflows page (twelve fills the card grid evenly). */
const { page, pageSize, search } = workflowsParams;

export const credentialsParams = { page, pageSize, search };
