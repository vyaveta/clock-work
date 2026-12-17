import { resultNameProblem, textOf } from "@/features/chat/rules";
import { HAS_VARIABLE } from "../for-each/config";
import { parseSpreadsheetId } from "../google-sheets/sheets-api";

/** Apify settings, shared by the dialog, the canvas card and the run. Written up in documentation/ASSETS_AND_APIFY_NODES.md. */
export type ApifyData = {
    variableName: string
    /** The saved Apify API token (a credential). */
    credentialId: string
    /** The Actor: "username/name", "username~name", its Apify Store link, or its ID. */
    actor: string
    /** The Actor's input, as JSON. {{variables}} inside the text values are filled in when the run starts. */
    input: string
    /** At most this many items are read from the run's results (and, for pay-per-result Actors, paid for). */
    maxItems: number
    /** Keep only these fields of every item (comma separated). Empty keeps them all. */
    fields: string
    /** The most the run may cost, in US dollars. Empty: no limit. */
    maxCostUsd: string
    /** How long to wait for the Actor to finish before stopping it. */
    waitMinutes: number
    /** Also add the items to a Google Sheet, in one go. */
    saveToSheet: boolean
    spreadsheet: string
    sheetName: string
    /** The fields to write, in order (comma separated). Empty: every field with a plain value, up to 26. */
    sheetColumns: string
    /** Skip an item when the sheet already has a row with the same value in this field's column. */
    uniqueBy: string
}

export const DEFAULT_APIFY: ApifyData = {
    variableName: "apify",
    credentialId: "",
    actor: "",
    input: "{}",
    maxItems: 100,
    fields: "",
    maxCostUsd: "1",
    waitMinutes: 10,
    saveToSheet: false,
    spreadsheet: "",
    sheetName: "Sheet1",
    sheetColumns: "",
    uniqueBy: "",
}

export const MAX_ITEMS = 1000
export const MAX_WAIT_MINUTES = 30
export const WAIT_OPTIONS = [2, 5, 10, 20, 30]
export const MAX_SHEET_COLUMNS = 26
/** The most the Actor's input may hold, once variables are filled in. */
export const MAX_INPUT_CHARS = 1_000_000

const whole = (value: unknown, fallback: number, min: number, max: number) => {
    const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
    return Number.isFinite(number) ? Math.min(max, Math.max(min, Math.round(number))) : fallback;
};

/** A step's saved settings, with anything missing or of the wrong kind replaced by the default. */
export function toApifyData(raw: unknown): ApifyData {
    const data = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    return {
        variableName: textOf(data.variableName, DEFAULT_APIFY.variableName),
        credentialId: textOf(data.credentialId),
        actor: textOf(data.actor).trim(),
        input: textOf(data.input, DEFAULT_APIFY.input),
        maxItems: whole(data.maxItems, DEFAULT_APIFY.maxItems, 1, MAX_ITEMS),
        fields: textOf(data.fields),
        maxCostUsd: typeof data.maxCostUsd === "number" ? String(data.maxCostUsd) : textOf(data.maxCostUsd, DEFAULT_APIFY.maxCostUsd).trim(),
        waitMinutes: whole(data.waitMinutes, DEFAULT_APIFY.waitMinutes, 1, MAX_WAIT_MINUTES),
        saveToSheet: data.saveToSheet === true,
        spreadsheet: textOf(data.spreadsheet).trim(),
        sheetName: textOf(data.sheetName, DEFAULT_APIFY.sheetName),
        sheetColumns: textOf(data.sheetColumns),
        uniqueBy: textOf(data.uniqueBy).trim(),
    };
}

/* ---------- The Actor ---------- */

export type ParsedActor = { ok: true; id: string; label: string } | { ok: false; message: string };

const NAME_PART = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const ACTOR_ID = /^[A-Za-z0-9]{12,24}$/;
const HOW_TO_WRITE = "Write it as username/name, like apify/website-content-crawler, or paste the Actor's link from the Apify Store.";

/**
 * Reads the Actor a person typed: "username/name", "username~name", a link to its Apify Store page or to it in
 * the Console, or its ID. `id` is what the API wants in the address; `label` is what people read.
 */
export function parseActor(raw: string): ParsedActor {
    const text = raw.trim();
    const bad = (message: string): ParsedActor => ({ ok: false, message });
    if (!text) return bad(`Enter the Actor to run. ${HOW_TO_WRITE}`);

    let path = text;
    if (/^https?:\/\//i.test(text)) {
        let url: URL;
        try {
            url = new URL(text);
        } catch {
            return bad(`That link can't be read. ${HOW_TO_WRITE}`);
        }
        const host = url.hostname.toLowerCase();
        const parts = url.pathname.split("/").filter(Boolean);
        if (host === "apify.com" || host === "www.apify.com") {
            if (parts.length < 2 || parts[0] === "store") return bad(`That link is not an Actor's page. Open the Actor in the Apify Store and copy its link. ${HOW_TO_WRITE}`);
            path = `${parts[0]}/${parts[1]}`;
        } else if (host === "console.apify.com") {
            const id = parts[0] === "actors" ? parts[1] : undefined;
            if (!id || id === "runs") return bad(`That link is not an Actor's page. ${HOW_TO_WRITE}`);
            path = id;
        } else {
            return bad(`Use a link from apify.com, or the Actor's name. ${HOW_TO_WRITE}`);
        }
    }

    const pair = path.split(/[/~]/);
    if (pair.length === 2 && NAME_PART.test(pair[0]) && NAME_PART.test(pair[1])) {
        return { ok: true, id: `${pair[0]}~${pair[1]}`, label: `${pair[0]}/${pair[1]}` };
    }
    if (pair.length === 1 && ACTOR_ID.test(pair[0])) return { ok: true, id: pair[0], label: pair[0] };
    return bad(`"${text.length > 60 ? `${text.slice(0, 60)}…` : text}" is not an Actor. ${HOW_TO_WRITE}`);
}

/* ---------- The input ---------- */

/** The Actor's input as an object, or what is wrong with the text. Variables are filled in later, when the run starts. */
export function readInputJson(text: string): { ok: true; value: Record<string, unknown> } | { ok: false; message: string } {
    const source = text.trim();
    if (!source) return { ok: true, value: {} };
    let parsed: unknown;
    try {
        parsed = JSON.parse(source);
    } catch (error) {
        const reason = error instanceof Error ? error.message.replace(/^JSON\.parse: /, "").replace(/ in JSON at position.*$/, "") : "";
        return {
            ok: false,
            message: `The input is not valid JSON${reason ? ` (${reason})` : ""}. Put variables inside quotes, like "{{item.url}}".`,
        };
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { ok: false, message: "The input has to be a JSON object, written between { and }." };
    return { ok: true, value: parsed as Record<string, unknown> };
}

/** "a, b ,c" as a clean list of names. */
export const splitNames = (text: string) => [...new Set(text.split(",").map((name) => name.trim()).filter(Boolean))];

/* ---------- Checking the settings ---------- */

export type ApifyField =
    | "variableName" | "credentialId" | "actor" | "input" | "maxItems" | "maxCostUsd" | "fields"
    | "spreadsheet" | "sheetName" | "sheetColumns" | "uniqueBy";

/** The first thing wrong with a step's settings, or null. Used by the dialog and by the run. */
export function apifyProblem(data: ApifyData): { field: ApifyField; message: string } | null {
    const problem = (field: ApifyField, message: string) => ({ field, message });

    const name = resultNameProblem(data.variableName);
    if (name) return problem("variableName", name);
    if (!data.credentialId) return problem("credentialId", "Choose the Apify API token to run with.");

    const actor = parseActor(data.actor);
    if (!actor.ok) return problem("actor", actor.message);
    const input = readInputJson(data.input);
    if (!input.ok) return problem("input", input.message);
    if (data.input.length > MAX_INPUT_CHARS) return problem("input", `Keep the input under ${MAX_INPUT_CHARS.toLocaleString()} characters.`);

    if (!Number.isInteger(data.maxItems) || data.maxItems < 1 || data.maxItems > MAX_ITEMS) return problem("maxItems", `Enter a whole number from 1 to ${MAX_ITEMS.toLocaleString()}.`);
    if (data.maxCostUsd.trim()) {
        const cost = Number(data.maxCostUsd);
        if (!Number.isFinite(cost) || cost <= 0 || cost > 10_000) return problem("maxCostUsd", "Enter an amount in US dollars, like 1 or 0.5, or leave it empty for no limit.");
    }
    if (splitNames(data.fields).length > 50 || data.fields.length > 2_000) return problem("fields", "Keep it to 50 fields or fewer.");

    if (data.saveToSheet) {
        // A link or tab made of variables is checked when the run fills it in.
        if (!data.spreadsheet.trim()) return problem("spreadsheet", "Paste the link of the Google Sheet to save to.");
        if (!HAS_VARIABLE.test(data.spreadsheet) && !parseSpreadsheetId(data.spreadsheet)) return problem("spreadsheet", "Enter a Google Sheets link or a spreadsheet ID.");
        if (!data.sheetName.trim()) return problem("sheetName", "Enter the name of the tab to save to.");
        const columns = splitNames(data.sheetColumns);
        if (columns.length > MAX_SHEET_COLUMNS) return problem("sheetColumns", `A sheet can take up to ${MAX_SHEET_COLUMNS} columns here.`);
        if (data.uniqueBy && columns.length && !columns.includes(data.uniqueBy)) return problem("uniqueBy", "That field is not one of the columns above. Add it to the list, or leave the columns empty.");
    }
    return null;
}

/* ---------- Results ---------- */

/** What later steps can read from the result. */
export const APIFY_FIELDS: [path: string, description: string][] = [
    ["items", "The scraped items, as a list. Loop over it with For each"],
    ["count", "How many items are in the list"],
    ["total", "How many items the run saved in all (can be more than the list holds)"],
    ["truncated", "true when some items were left out of the list, because of your limit or its size"],
    ["status", "How the run ended: SUCCEEDED"],
    ["runId", "The run's ID in Apify"],
    ["datasetId", "The ID of the dataset the items were read from"],
    ["consoleUrl", "A link to the run in the Apify Console"],
    ["usageUsd", "What the run cost in US dollars (an estimate just after it ends)"],
    ["savedToSheet", "How many rows were added to the Google Sheet, when saving is on"],
];

/** Actors that people start with. Their pages on the Apify Store were read to write these inputs, but Actors change: they are starting points. */
export const EXAMPLES: { id: string; label: string; actor: string; input: Record<string, unknown>; maxItems: number; hint: string }[] = [
    {
        id: "website", label: "Read a website", actor: "apify/website-content-crawler", maxItems: 20,
        input: { startUrls: [{ url: "https://example.com" }], maxCrawlPages: 10, maxCrawlDepth: 1 },
        hint: "Crawls pages from a start address and reads their text. Each item is one page, with its url and text.",
    },
    {
        id: "google", label: "Google search", actor: "apify/google-search-scraper", maxItems: 10,
        input: { queries: "remote python developer jobs", countryCode: "us", languageCode: "en", maxPagesPerQuery: 1 },
        hint: "One line per search in queries. Each item is one results page, with its organicResults inside.",
    },
    {
        id: "maps", label: "Google Maps places", actor: "compass/crawler-google-places", maxItems: 50,
        input: { searchStringsArray: ["restaurant"], locationQuery: "New York, USA", maxCrawledPlacesPerSearch: 20, language: "en" },
        hint: "Finds businesses on Google Maps. Each item is a place, with its title, address, phone and website.",
    },
    {
        id: "jobs", label: "LinkedIn jobs", actor: "cheap_scraper/linkedin-job-scraper", maxItems: 25,
        input: { keyword: ["Python Developer"], locations: ["India"], publishedAt: "r604800", saveOnlyUniqueItems: true, maxItems: 25 },
        hint: "Job listings by keyword and place, from the past week. Each item is one job. No LinkedIn login is needed.",
    },
];

/** The line under the step on the canvas. */
export function describeApify(data: ApifyData) {
    if (apifyProblem(data)) return "Double-click to set up";
    const actor = parseActor(data.actor);
    return actor.ok ? actor.label : "Double-click to set up";
}
