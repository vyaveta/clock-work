/**
 * Fired on `window` when the open workflow has been saved. A step added since the last save
 * can't follow its live status until it is saved, so it tries again then (see useNodeStatus).
 */
export const WORKFLOW_SAVED_EVENT = "clockwork:workflow-saved"
