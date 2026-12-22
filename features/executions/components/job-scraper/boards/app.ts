/** The sources searched inside the app: no browser needed. */
import type { InAppSource } from "../catalog";
import { linkedinBoard } from "./linkedin";
import { remoteApis, remoteBoard } from "./remote";
import type { JobBoard } from "./types";

export const appBoards: Record<InAppSource, () => JobBoard> = {
  linkedin: () => linkedinBoard(),
  remotive: () => remoteBoard(remoteApis.remotive),
  remoteok: () => remoteBoard(remoteApis.remoteok),
  jobicy: () => remoteBoard(remoteApis.jobicy),
};
