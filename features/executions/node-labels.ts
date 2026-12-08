/** Display names for node types, shared by the execution history (server) and its pages. */
export const NODE_LABELS: Record<string, string> = {
    INITIAL: "Start",
    MANUAL_TRIGGER: "Manual trigger",
    GOOGLE_FORM_TRIGGER: "Google Form trigger",
    STRIPE_TRIGGER: "Stripe trigger",
    SCHEDULE_TRIGGER: "Schedule",
    GOOGLE_SHEETS_TRIGGER: "Google Sheets trigger",
    RSS_TRIGGER: "RSS Trigger",
    HTTP_REQUEST: "HTTP request",
    JOB_SCRAPER: "Job search",
    HR_EMAIL_FINDER: "Find HR emails",
    ANTHROPIC: "Anthropic",
    GEMINI: "Gemini",
    OPENAI: "OpenAI",
    GROQ: "Groq",
    GMAIL_SEND: "Send Gmail",
    GOOGLE_SHEETS: "Google Sheets",
    FACEBOOK_POST: "Post to Facebook",
    INSTAGRAM_POST: "Post to Instagram",
    RSS_READ: "RSS Read",
    DELAY: "Delay",
    IF_ELSE: "If/Else",
    CAMPAIGN: "Job campaign",
    CAMPAIGN_WRITE: "Write email with AI",
    CAMPAIGN_SEND: "Send email",
};

export const nodeLabel = (type: string) => NODE_LABELS[type] ?? type.toLowerCase().replace(/_/g, " ");
