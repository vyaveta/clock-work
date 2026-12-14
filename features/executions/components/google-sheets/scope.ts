export const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets";

export const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";

// Reading mail and the whole Drive are "restricted" scopes: only the Gmail trigger and the Drive step ask for them.
export const GMAIL_READ_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";

export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive";

// Calendar scopes are "sensitive", a lighter class than the two above.
export const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events";
/** Only for choosing a calendar other than the account's own. */
export const CALENDAR_LIST_SCOPE = "https://www.googleapis.com/auth/calendar.calendarlist.readonly";

// Every connect button asks for both, so connecting one feature never leaves the newest Google token without the other's permission.
// Anything granted earlier stays in the new token too (better-auth asks Google to include granted scopes).
export const GOOGLE_WORKSPACE_SCOPES = [GMAIL_SEND_SCOPE, SHEETS_SCOPE];
