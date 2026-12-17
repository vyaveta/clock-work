import { isSecretKey } from "@/features/executions/server/history";

/**
 * The Actor's input as the run history keeps it: whatever sits under a name that looks secret (a password, a cookie,
 * a token) is hidden, of any kind. The history itself only hides text, so a list of cookies would show.
 */
export function maskedInput(value: unknown, depth = 0): unknown {
    if (depth > 30) return null;
    if (Array.isArray(value)) return value.map((item) => maskedInput(item, depth + 1));
    if (value && typeof value === "object") {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => {
            const hidden = isSecretKey(key) && (typeof item === "object" ? item !== null : typeof item === "string" && item !== "");
            return [key, hidden ? "••••••" : maskedInput(item, depth + 1)];
        }));
    }
    return value;
}

/**
 * The Actor input text of an Apify step as a public copy of a workflow shows it: what sits under a name that looks
 * secret is hidden. Text that is not valid JSON can't be checked, so it is left out altogether.
 */
export function publicInputText(text: string) {
    try {
        return JSON.stringify(maskedInput(JSON.parse(text)), null, 2);
    } catch {
        return "{}";
    }
}
