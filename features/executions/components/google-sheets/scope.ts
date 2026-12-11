export const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets";

export const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";

// Reading mail and the whole Drive are "restricted" scopes: only the Gmail trigger and the Drive step ask for them.
export const GMAIL_READ_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";

export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive";

// Every connect button asks for both, so connecting one feature never leaves the newest Google token without the other's permission.
// Anything granted earlier stays in the new token too (better-auth asks Google to include granted scopes).
export const GOOGLE_WORKSPACE_SCOPES = [GMAIL_SEND_SCOPE, SHEETS_SCOPE];
