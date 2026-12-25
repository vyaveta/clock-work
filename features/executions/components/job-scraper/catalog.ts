/** Every job source the step can search. Pure, so the app and the program on people's computers read the same list. */
import type { JobSource } from "./types";

export const jobSources: Record<JobSource, {
  name: string;
  /** Read with a real browser, on the workflow owner's own computer (documentation/MY_COMPUTER.md). The others run in the app. */
  browser: boolean;
}> = {
  linkedin: { name: "LinkedIn", browser: false },
  internshala: { name: "Internshala", browser: true },
  shine: { name: "Shine", browser: true },
  remotive: { name: "Remotive", browser: false },
  remoteok: { name: "Remote OK", browser: false },
  jobicy: { name: "Jobicy", browser: false },
  indeed: { name: "Indeed", browser: true },
  naukri: { name: "Naukri", browser: true },
};

export type BrowserSource = "internshala" | "shine" | "indeed" | "naukri";
export type InAppSource = Exclude<JobSource, BrowserSource>;

export const supportedSources = Object.keys(jobSources) as JobSource[];
export const needsBrowser = (source: JobSource): source is BrowserSource => jobSources[source].browser;

export const boardNames = Object.fromEntries(supportedSources.map((source) => [source, jobSources[source].name])) as Record<JobSource, string>;

/** Boards whose listing pages hold the full description, and the addresses they are on. Remote boards send it with their results. */
export const boardHosts: Partial<Record<JobSource, RegExp>> = {
  linkedin: /(?:^|\.)linkedin\.com$/i,
  internshala: /(?:^|\.)internshala\.com$/i,
  shine: /(?:^|\.)shine\.com$/i,
  indeed: /(?:^|\.)indeed\.com$/i,
  naukri: /(?:^|\.)naukri\.com$/i,
};
