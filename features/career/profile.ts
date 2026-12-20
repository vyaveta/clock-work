/**
 * What a person's career profile holds, and the rules for it. Pure: the form, the server, the resume reader and the
 * tests all go through this one file, so what is saved looks the same whichever way it got there.
 */
import { parseLink } from "@/features/campaigns/manual-job";

export const CAREER_LIMITS = {
    headline: 120,
    location: 120,
    summary: 1500,
    maxYears: 60,
    skills: 60,
    skillName: 40,
    /** The skills shown on the public profile. */
    keySkills: 12,
    experience: 15,
    title: 120,
    company: 120,
    period: 30,
    roleDetails: 2500,
    education: 10,
    degree: 150,
    school: 150,
    grade: 40,
    projects: 10,
    projectName: 100,
    projectLink: 300,
    projectDetails: 1000,
    other: 3000,
} as const;

export type Skill = { name: string; key: boolean };
export type Experience = { title: string; company: string; from: string; to: string; details: string };
export type Education = { degree: string; school: string; from: string; to: string; grade: string };
export type Project = { name: string; link: string; details: string };

export type CareerProfile = {
    headline: string;
    location: string;
    /** Years of work experience; null when not given. */
    years: number | null;
    summary: string;
    skills: Skill[];
    experience: Experience[];
    education: Education[];
    projects: Project[];
    /** Anything else the AI may use: certificates, achievements, languages, notice period, expected pay. */
    other: string;
};

/** A new one each time, so nobody ever changes a list that others share. */
export const emptyCareer = (): CareerProfile => ({
    headline: "", location: "", years: null, summary: "", skills: [], experience: [], education: [], projects: [], other: "",
});

export const blankExperience = (): Experience => ({ title: "", company: "", from: "", to: "", details: "" });
export const blankEducation = (): Education => ({ degree: "", school: "", from: "", to: "", grade: "" });
export const blankProject = (): Project => ({ name: "", link: "", details: "" });

/** `field` says where: "years", "skills", "experience.2.title"... so a form can open the right place. */
export type CareerProblem = { field: string; message: string };

// Control characters, except the tab and the line break, and the ones that flip the direction of text, can only do harm.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u2028\u2029\u202A-\u202E\u2066-\u2069]/g;

/** One line: line breaks and runs of spaces become single spaces. */
const oneLine = (value: unknown) => (typeof value === "string" ? value : "").replace(CONTROL, " ").replace(/\s+/g, " ").trim();

/** Several lines: line breaks are kept, runs of blank lines are cut to one. */
const manyLines = (value: unknown) => (typeof value === "string" ? value : "")
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const grouped = (count: number) => count.toLocaleString("en");

/** Cleans one text value. A value that is too long is cut and reported, so the AI's text is kept and a person is told. */
function field(value: unknown, max: number, name: string, where: string, problems: CareerProblem[], multiline = false) {
    const text = multiline ? manyLines(value) : oneLine(value);
    if (text.length <= max) return text;
    problems.push({ field: where, message: `${name} is too long (at most ${grouped(max)} characters).` });
    return text.slice(0, max).trim();
}

function cleanYears(value: unknown, problems: CareerProblem[]) {
    if (value === null || value === undefined || (typeof value === "string" && !value.trim())) return null;
    const wrong = () => {
        problems.push({ field: "years", message: `Years of experience must be a number from 0 to ${CAREER_LIMITS.maxYears}.` });
        return null;
    };
    const number = typeof value === "number" ? value : typeof value === "string" ? Number(/^\s*(\d+(?:[.,]\d+)?)/.exec(value)?.[1].replace(",", ".") ?? NaN) : NaN;
    if (!Number.isFinite(number) || number < 0 || number > CAREER_LIMITS.maxYears) return wrong();
    return Math.round(number * 10) / 10;
}

/**
 * The skills, once each (the case does not matter), in the order given. At most 12 are key skills: the first ones are
 * kept and the rest stay as plain skills.
 */
function cleanSkills(input: unknown, problems: CareerProblem[]) {
    const found = new Map<string, Skill>();
    let tooMany = false;
    for (const item of Array.isArray(input) ? input : []) {
        const raw = typeof item === "string" ? { name: item, key: false } : item && typeof item === "object" ? item as { name?: unknown; key?: unknown } : null;
        const name = field(raw?.name, CAREER_LIMITS.skillName, "A skill's name", "skills", problems);
        if (!raw || !name) continue;
        const known = found.get(name.toLowerCase());
        if (known) known.key = known.key || raw.key === true;
        else if (found.size >= CAREER_LIMITS.skills) tooMany = true;
        else found.set(name.toLowerCase(), { name, key: raw.key === true });
    }
    if (tooMany) problems.push({ field: "skills", message: `You can list at most ${CAREER_LIMITS.skills} skills.` });
    let keys = 0;
    let tooManyKeys = false;
    const skills = [...found.values()].map((skill) => {
        if (!skill.key) return skill;
        if (keys < CAREER_LIMITS.keySkills) { keys++; return skill; }
        tooManyKeys = true;
        return { ...skill, key: false };
    });
    if (tooManyKeys) problems.push({ field: "skills", message: `You can pick at most ${CAREER_LIMITS.keySkills} key skills.` });
    return skills;
}

type FieldSpec<T> = { name: keyof T & string; label: string; max: number; multiline?: boolean; link?: boolean };
type ListSpec<T> = {
    key: "experience" | "education" | "projects";
    /** "Experience 2: ..." in messages. */
    label: string;
    /** What one is called, for "You can add at most 15 jobs." */
    noun: string;
    max: number;
    fields: FieldSpec<T>[];
    /** Whether an item says anything: one with only dates, for example, is dropped. */
    meaningful: (item: T) => boolean;
};

const EXPERIENCE: ListSpec<Experience> = {
    key: "experience", label: "Experience", noun: "jobs", max: CAREER_LIMITS.experience,
    fields: [
        { name: "title", label: "Job title", max: CAREER_LIMITS.title },
        { name: "company", label: "Company", max: CAREER_LIMITS.company },
        { name: "from", label: "Start", max: CAREER_LIMITS.period },
        { name: "to", label: "End", max: CAREER_LIMITS.period },
        { name: "details", label: "Details", max: CAREER_LIMITS.roleDetails, multiline: true },
    ],
    meaningful: (item) => Boolean(item.title || item.company || item.details),
};
const EDUCATION: ListSpec<Education> = {
    key: "education", label: "Education", noun: "education entries", max: CAREER_LIMITS.education,
    fields: [
        { name: "degree", label: "Degree", max: CAREER_LIMITS.degree },
        { name: "school", label: "School or university", max: CAREER_LIMITS.school },
        { name: "from", label: "Start", max: CAREER_LIMITS.period },
        { name: "to", label: "End", max: CAREER_LIMITS.period },
        { name: "grade", label: "Grade", max: CAREER_LIMITS.grade },
    ],
    meaningful: (item) => Boolean(item.degree || item.school),
};
const PROJECTS: ListSpec<Project> = {
    key: "projects", label: "Project", noun: "projects", max: CAREER_LIMITS.projects,
    fields: [
        { name: "name", label: "Project name", max: CAREER_LIMITS.projectName },
        { name: "link", label: "Link", max: CAREER_LIMITS.projectLink, link: true },
        { name: "details", label: "Details", max: CAREER_LIMITS.projectDetails, multiline: true },
    ],
    meaningful: (item) => Boolean(item.name || item.details),
};

function cleanList<T extends Record<string, string>>(input: unknown, spec: ListSpec<T>, problems: CareerProblem[]): T[] {
    const kept: T[] = [];
    let tooMany = false;
    // A problem points at the place the item had in what was sent, which is its place in the form, blank cards included.
    for (const [index, raw] of (Array.isArray(input) ? input : []).entries()) {
        if (!raw || typeof raw !== "object") continue;
        const where = `${spec.key}.${index}`;
        const prefix = `${spec.label} ${index + 1}: `;
        const item = {} as Record<string, string>;
        for (const part of spec.fields) {
            const own = `${where}.${part.name}`;
            const before = problems.length;
            let value = field((raw as Record<string, unknown>)[part.name], part.max, part.label, own, problems, part.multiline);
            if (problems.length > before) problems[problems.length - 1].message = prefix + problems[problems.length - 1].message;
            if (part.link && value) {
                const link = parseLink(value);
                if (link === null || link.length > part.max) {
                    problems.push({ field: own, message: `${prefix}The link must be a web address, like https://github.com/you/project.` });
                    value = "";
                } else value = link;
            }
            item[part.name] = value;
        }
        if (!spec.meaningful(item as T)) continue;
        if (kept.length >= spec.max) { tooMany = true; continue; }
        kept.push(item as T);
    }
    if (tooMany) problems.push({ field: spec.key, message: `You can add at most ${spec.max} ${spec.noun}.` });
    return kept;
}

/**
 * Cleans a profile from anywhere: the form, a request, the resume reader or the database. It never throws; what it
 * cannot use is dropped. `problems` lists everything that was cut or refused, so the form's route can answer with the
 * first one while the resume reader ignores them and keeps what fits.
 */
export function cleanCareer(input: unknown): { career: CareerProfile; problems: CareerProblem[] } {
    const raw = (input && typeof input === "object" && !Array.isArray(input) ? input : {}) as Record<string, unknown>;
    const problems: CareerProblem[] = [];
    const career: CareerProfile = {
        headline: field(raw.headline, CAREER_LIMITS.headline, "Headline", "headline", problems),
        location: field(raw.location, CAREER_LIMITS.location, "Location", "location", problems),
        years: cleanYears(raw.years, problems),
        summary: field(raw.summary, CAREER_LIMITS.summary, "Summary", "summary", problems, true),
        skills: cleanSkills(raw.skills, problems),
        experience: cleanList<Experience>(raw.experience, EXPERIENCE, problems),
        education: cleanList<Education>(raw.education, EDUCATION, problems),
        projects: cleanList<Project>(raw.projects, PROJECTS, problems),
        other: field(raw.other, CAREER_LIMITS.other, "Extra information", "other", problems, true),
    };
    return { career, problems };
}

export const keySkillsOf = (career: Pick<CareerProfile, "skills">) => career.skills.filter((skill) => skill.key).map((skill) => skill.name);

/** Nothing worth giving to the AI. */
export const careerIsEmpty = (career: CareerProfile) =>
    !career.headline && !career.summary && !career.other && !career.skills.length && !career.experience.length && !career.education.length && !career.projects.length;

/** Pieces of a typed or pasted list of skills: "React, Node.js; SQL" or one per line, with or without bullets. */
export const splitSkills = (text: string) => text.split(/[,;\n\r|•·]+/).map((piece) => oneLine(piece.replace(/^\s*[-*]\s+/, ""))).filter(Boolean);

/**
 * Two profiles into one. `resume` is the profile read from a resume, `mine` what the person has. With "resume" what
 * the resume says wins wherever it says something; with "mine" the person's own words stay and the resume only fills
 * what is empty. Skills are added from both either way. With "mine", the key skills (the ones shown on the public
 * profile) stay as the person picked them: the resume's are only taken over when they picked none.
 */
export function mergeCareer(mine: CareerProfile, resume: CareerProfile, mode: "resume" | "mine"): CareerProfile {
    const [first, second] = mode === "resume" ? [resume, mine] : [mine, resume];
    const pick = <T>(a: T, b: T, empty: (value: T) => boolean) => (empty(a) ? b : a);
    const hasKeys = mine.skills.some((skill) => skill.key);
    const mineKeys = new Set(mine.skills.filter((skill) => skill.key).map((skill) => skill.name.toLowerCase()));
    const resumeKeys = new Set(resume.skills.filter((skill) => skill.key).map((skill) => skill.name.toLowerCase()));
    const skills = [...first.skills, ...second.skills.filter((skill) => !first.skills.some((other) => other.name.toLowerCase() === skill.name.toLowerCase()))]
        .map((skill) => {
            const name = skill.name.toLowerCase();
            // "resume": a key skill of either stays one. "mine": the person's own stars only, and the resume's when they have none.
            return { ...skill, key: mode === "resume" ? mineKeys.has(name) || resumeKeys.has(name) : hasKeys ? mineKeys.has(name) : resumeKeys.has(name) };
        });
    return cleanCareer({
        headline: pick(first.headline, second.headline, (value) => !value),
        location: pick(first.location, second.location, (value) => !value),
        years: pick(first.years, second.years, (value) => value === null),
        summary: pick(first.summary, second.summary, (value) => !value),
        skills,
        experience: pick(first.experience, second.experience, (value) => !value.length),
        education: pick(first.education, second.education, (value) => !value.length),
        projects: pick(first.projects, second.projects, (value) => !value.length),
        other: pick(first.other, second.other, (value) => !value),
    }).career;
}

/** How many of each, for "Found 12 skills, 3 jobs...". */
export const careerCounts = (career: CareerProfile) => ({
    skills: career.skills.length,
    keySkills: keySkillsOf(career).length,
    jobs: career.experience.length,
    education: career.education.length,
    projects: career.projects.length,
});

const period = (from: string, to: string) => (from && to ? `${from} to ${to}` : from ? `from ${from}` : to ? `until ${to}` : "");
const lineOf = (...parts: string[]) => parts.filter(Boolean).join(", ");

function render(career: CareerProfile, detailsCap: number) {
    const cut = (text: string) => (text.length > detailsCap ? `${text.slice(0, detailsCap).trim()}…` : text);
    const indent = (text: string) => cut(text).split("\n").map((line) => `  ${line}`).join("\n");
    const out: string[] = [];
    if (career.headline) out.push(`Headline: ${career.headline}`);
    if (career.location) out.push(`Location: ${career.location}`);
    if (career.years !== null) out.push(`Years of experience: ${career.years}`);
    if (career.summary) out.push(`Summary: ${cut(career.summary)}`);
    if (career.skills.length) {
        const keys = career.skills.filter((skill) => skill.key).map((skill) => skill.name);
        out.push(`Skills: ${career.skills.map((skill) => skill.name).join(", ")}`);
        if (keys.length) out.push(`Strongest skills: ${keys.join(", ")}`);
    }
    if (career.experience.length) {
        out.push("Experience:");
        for (const job of career.experience) {
            const head = job.title && job.company ? `${job.title} at ${job.company}` : job.title || job.company;
            const when = period(job.from, job.to);
            out.push(`- ${[head, when ? `(${when})` : ""].filter(Boolean).join(" ")}`);
            if (job.details) out.push(indent(job.details));
        }
    }
    if (career.education.length) {
        out.push("Education:");
        for (const item of career.education) {
            const when = period(item.from, item.to);
            out.push(`- ${[lineOf(item.degree, item.school), when ? `(${when})` : "", item.grade ? `Grade: ${item.grade}` : ""].filter(Boolean).join(" ")}`);
        }
    }
    if (career.projects.length) {
        out.push("Projects:");
        for (const project of career.projects) {
            out.push(`- ${[project.name, project.link ? `(${project.link})` : ""].filter(Boolean).join(" ")}`);
            if (project.details) out.push(indent(project.details));
        }
    }
    if (career.other) out.push(`Other details:\n${cut(career.other)}`);
    return out.join("\n");
}

/**
 * The profile as plain text for the AI. A profile that fills every field to its limit is long, and an AI's free tier
 * takes only so much at a time, so the long free-text parts (what was done in each job) are shortened until it fits.
 */
export function careerToText(career: CareerProfile, maxChars = 14_000) {
    let text = "";
    for (const cap of [Infinity, 1200, 600, 300, 150]) {
        text = render(career, cap);
        if (text.length <= maxChars) return text;
    }
    return text.slice(0, maxChars).trim();
}
