/** The candidate details and writing instructions used for every campaign email. */
export type CampaignProfile = {
    name: string;
    phone: string;
    website: string;
    github: string;
    linkedin: string;
    /** Empty means "use the default", which follows the details above. */
    instructions: string;
    /** Addresses, domains and company names that must never be emailed, one per line. */
    doNotContact: string;
};

export const EMPTY_PROFILE: CampaignProfile = { name: "", phone: "", website: "", github: "", linkedin: "", instructions: "", doNotContact: "" };

const LINKS = [["linkedin", "LinkedIn"], ["github", "GitHub"], ["website", "Portfolio"]] as const;

/** The most characters the Never email list may have: about 800 addresses. */
export const MAX_DO_NOT_CONTACT = 20_000;

/**
 * The Never email list to save after someone edited it. The app may have added addresses while the form was open
 * (an email came back), and those stay: `was` is the list the form opened with, `saved` the one stored now.
 */
export function mergeDoNotContact({ edited, was, saved }: { edited: string; was: string; saved: string }) {
    const split = (text: string) => text.split(/[\n,;]+/).map((entry) => entry.trim()).filter(Boolean);
    const known = new Set([...split(was), ...split(edited)].map((entry) => entry.toLowerCase()));
    const added = split(saved).filter((entry) => !known.has(entry.toLowerCase()));
    return [edited.trimEnd(), ...added].filter(Boolean).join("\n");
}

/** Default instructions, written from what the user filled in. */
export function defaultInstructions(profile: CampaignProfile) {
    const links = LINKS.filter(([key]) => profile[key]).map(([, label]) => label);
    return [
        "Write a short, friendly and professional email applying for this role (under 170 words), in three short paragraphs.",
        "Open with one line on why this role and company interest me, using details from the job.",
        "Then give two or three strengths from my resume that match the job's requirements, with concrete results where the resume has them.",
        links.length ? `Where it helps, point to my ${links.join(" or ")} (the links are in my signature, do not repeat them).` : "",
        "End by asking for a short call and mention that my resume is attached.",
        "Plain, confident language: no buzzwords, no flattery, no exclamation marks.",
    ].filter(Boolean).join("\n");
}

/** Sign-off added by the app, so the AI never has to guess names or links. */
export function buildSignature(profile: CampaignProfile) {
    return [
        "Best regards,",
        profile.name,
        profile.phone,
        ...LINKS.filter(([key]) => profile[key]).map(([key, label]) => `${label}: ${profile[key]}`),
    ].filter(Boolean).join("\n");
}

/** Drops lines like "[Your Name]" and any sign-off the AI wrote anyway, and makes sure there is a greeting. */
export function cleanEmailBody(body: string) {
    const lines = body.replace(/\r\n/g, "\n").split("\n").filter((line) => !/^\s*\[[^\]]{2,60}\]\s*$/.test(line));
    const signOff = lines.findIndex((line, index) => index > lines.length - 8 && /^\s*(best|kind|warm)?\s*(regards|sincerely|thanks|thank you|cheers)[,!.]?\s*$/i.test(line));
    const text = (signOff >= 0 ? lines.slice(0, signOff) : lines).join("\n").trim();
    return /^(dear|hi|hello|greetings|good (morning|afternoon))\b/i.test(text) ? text : `Dear Hiring Team,\n\n${text}`;
}

const httpUrl = (value: string) => {
    try {
        const url = new URL(value);
        return url.protocol === "https:" || url.protocol === "http:";
    } catch {
        return false;
    }
};

/** Checks user input; returns the cleaned profile or a message for the form. */
export function parseProfile(input: Record<string, unknown>): { profile: CampaignProfile } | { error: string } {
    const text = (key: keyof CampaignProfile, max: number) => String(input[key] ?? "").trim().slice(0, max);
    const profile: CampaignProfile = {
        name: text("name", 100),
        phone: text("phone", 30),
        website: text("website", 300),
        github: text("github", 300),
        linkedin: text("linkedin", 300),
        instructions: text("instructions", 3000),
        doNotContact: text("doNotContact", MAX_DO_NOT_CONTACT),
    };
    if (!profile.name) return { error: "Add your name." };
    if (profile.phone && !/^[+\d][\d\s().-]{5,}$/.test(profile.phone)) return { error: "Enter a valid phone number." };
    for (const [key, label] of LINKS) {
        if (profile[key] && !httpUrl(profile[key])) return { error: `${label} must be a full link starting with https://` };
    }
    return { profile };
}
