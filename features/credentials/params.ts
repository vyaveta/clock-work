import { parseAsString, parseAsStringLiteral } from "nuqs/server";
import { workflowsParams } from "@/features/workflows/params";
import { CREDENTIAL_CATEGORIES, CREDENTIAL_TYPE_ORDER } from "./credential-types";

/** Search and paging, as on the workflows page (twelve fills the card grid evenly). */
const { page, pageSize, search } = workflowsParams;

export const credentialsParams = { page, pageSize, search, kind: parseAsStringLiteral(CREDENTIAL_CATEGORIES) };

/**
 * Adding a credential. `type` is the service, or nothing while one is being picked. `from=step` means a step's "Add"
 * link opened this tab, and `for=speak:gemini` that Pika needs it for that job.
 */
export const newCredentialParams = { type: parseAsStringLiteral(CREDENTIAL_TYPE_ORDER), from: parseAsString, for: parseAsString };
