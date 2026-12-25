/** The sources read with a real browser. Only the program on the person's own computer (worker/) uses these: the app never loads a browser. */
import type { BrowserSource } from "../catalog";
import { internshalaBoard } from "./internshala";
import { indeedBoard, naukriBoard } from "./search-page";
import { shineBoard } from "./shine";
import type { JobBoard, OpenSession } from "./types";

export const browserBoards: Record<BrowserSource, (openSession: OpenSession) => JobBoard> = {
  internshala: internshalaBoard,
  shine: shineBoard,
  indeed: indeedBoard,
  naukri: naukriBoard,
};
