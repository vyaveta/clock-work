/** A site that does not let us read a page. It is reported as it is and never tried again or worked around. */
export class SiteRefusedError extends Error {
  readonly reason: "blocked" | "limited" | "signin" | "robots";

  constructor(message: string, reason: SiteRefusedError["reason"]) {
    super(message);
    this.name = "SiteRefusedError";
    this.reason = reason;
  }
}
