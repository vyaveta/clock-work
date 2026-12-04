export const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets";

export const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";

// Every connect button asks for both, so connecting one feature never leaves the
// newest Google token without the other's permission.
export const GOOGLE_WORKSPACE_SCOPES = [GMAIL_SEND_SCOPE, SHEETS_SCOPE];
