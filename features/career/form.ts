/**
 * The career form's own state, and how it becomes a profile. Pure: the page keeps its form in this shape (years as the
 * text typed, each card with an id so React can tell them apart), and everything that is saved or compared goes through
 * `cleanCareer`, the same rules the server applies.
 */
import {
    careerCounts,
    cleanCareer,
    type CareerProblem,
    type CareerProfile,
    type Education,
    type Experience,
    type Project,
    type Skill,
} from "./profile";

type WithId<T> = T & { id: string };

export type CareerForm = {
    headline: string;
    location: string;
    /** As typed: "4", "4.5", "4,5". Empty is none. */
    years: string;
    summary: string;
    skills: Skill[];
    experience: WithId<Experience>[];
    education: WithId<Education>[];
    projects: WithId<Project>[];
    other: string;
};

let issued = 0;
/**
 * Ids only tell the cards apart; they are never saved or shown. The first render gets the same ones on the server and in the
 * browser (`stable`), so nothing differs when the page is hydrated; later ones are new each time.
 */
const idFor = (stable: boolean, index: number) => (stable ? `s${index}` : `n${++issued}`);

const withIds = <T>(items: T[], stable: boolean): WithId<T>[] => items.map((item, index) => ({ ...item, id: idFor(stable, index) }));

export const newCardId = () => idFor(false, 0);

export function toForm(career: CareerProfile, stable = false): CareerForm {
    return {
        headline: career.headline,
        location: career.location,
        years: career.years === null ? "" : String(career.years),
        summary: career.summary,
        skills: career.skills.map((skill) => ({ ...skill })),
        experience: withIds(career.experience, stable),
        education: withIds(career.education, stable),
        projects: withIds(career.projects, stable),
        other: career.other,
    };
}

/** A card without its id: the id only tells cards apart on the page and is never saved or sent. */
const withoutId = <T extends { id: string }>(card: T): Omit<T, "id"> => {
    const rest: Partial<T> = { ...card };
    delete rest.id;
    return rest as Omit<T, "id">;
};

/** The form as plain data, for `cleanCareer` and for the request that saves it. */
export function fromForm(form: CareerForm) {
    return {
        headline: form.headline,
        location: form.location,
        years: form.years,
        summary: form.summary,
        skills: form.skills,
        experience: form.experience.map(withoutId),
        education: form.education.map(withoutId),
        projects: form.projects.map(withoutId),
        other: form.other,
    };
}

/** What would be saved from the form, and what is wrong with it. */
export const checkForm = (form: CareerForm): { career: CareerProfile; problems: CareerProblem[] } => cleanCareer(fromForm(form));

/**
 * Whether the form differs from what is saved. A form with a problem counts as changed, so it can still be saved and the
 * problem is told, instead of the button staying off for no visible reason.
 */
export function isDirty(form: CareerForm, saved: CareerProfile) {
    const { career, problems } = checkForm(form);
    return problems.length > 0 || JSON.stringify(career) !== JSON.stringify(saved);
}

const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

/** What a resume gave, in a few words: "14 skills (6 starred), 3 jobs, 1 education entry". Empty when it gave nothing countable. */
export function describeFound(career: CareerProfile) {
    const counts = careerCounts(career);
    return [
        counts.skills ? `${plural(counts.skills, "skill")}${counts.keySkills ? ` (${counts.keySkills} starred)` : ""}` : "",
        counts.jobs ? plural(counts.jobs, "job") : "",
        counts.education ? plural(counts.education, "education entry", "education entries") : "",
        counts.projects ? plural(counts.projects, "project") : "",
    ].filter(Boolean).join(", ");
}

/** The cards a field name points at: "experience.2.title" is the third job. Null for a field that is not in a list. */
export function cardOf(field: string): { list: "experience" | "education" | "projects"; index: number } | null {
    const match = /^(experience|education|projects)\.(\d+)\./.exec(field);
    return match ? { list: match[1] as "experience" | "education" | "projects", index: Number(match[2]) } : null;
}

/**
 * Adds typed or pasted skills to a list. Names that are there already (in any case) are left out, a name longer than
 * `maxName` is refused and said, and the list never grows past `max`.
 */
export function addSkills(
    current: Skill[],
    names: string[],
    limits: { max: number; maxName: number },
): { skills: Skill[]; added: number; message: string } {
    const skills = [...current];
    const seen = new Set(skills.map((skill) => skill.name.toLowerCase()));
    let added = 0;
    const tooLong: string[] = [];
    let full = false;
    for (const name of names) {
        if (seen.has(name.toLowerCase())) continue;
        if (name.length > limits.maxName) {
            tooLong.push(name);
            continue;
        }
        if (skills.length >= limits.max) {
            full = true;
            continue;
        }
        skills.push({ name, key: false });
        seen.add(name.toLowerCase());
        added++;
    }
    const notes = [
        tooLong.length ? `“${tooLong[0].slice(0, 20)}…” is longer than ${limits.maxName} characters, so ${tooLong.length === 1 ? "it was" : `${tooLong.length} skills were`} not added.` : "",
        full ? `You can list at most ${limits.max} skills.` : "",
    ].filter(Boolean);
    return { skills, added, message: notes.join(" ") };
}
