/** What one report may hold. Shared by the form and the server. */
export const MAX_TITLE = 120;
export const MAX_DETAILS = 5000;
export const MAX_PAGE = 200;
export const MAX_SCREENSHOTS = 3;
/** After the browser has shrunk it. Three stay under the 4.5 MB that a hosted request can carry. */
export const MAX_SCREENSHOT_BYTES = 1_200_000;
/** Per user, so one account can't fill the database. */
export const MAX_REPORTS_PER_DAY = 10;
