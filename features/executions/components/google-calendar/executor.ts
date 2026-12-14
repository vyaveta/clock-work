import { randomBytes } from "node:crypto";
import Handlebars from "handlebars";
import { NonRetriableError } from "inngest";
import type { NodeExecutor, WorkflowContext } from "@/features/executions/types";
import { withNodeStatus } from "@/features/executions/lib/node-status";
import { getGoogleAccessToken } from "@/features/google/access-token";
import prisma from "@/lib/db";
import { CALENDAR_SCOPE } from "../google-sheets/scope";
import { CALENDAR_OPERATIONS, CALENDAR_RANGES, MAX_GUESTS, calendarProblem, eventSpan, parseEventId, parseGuests, toGoogleCalendarData, type GoogleCalendarData } from "./config";
import { runCalendarOperation, type CalendarRequest } from "./calendar-api";
import { WHEN_HINT, addDays, dateOf, instantOf, parseWhen, type When } from "./time";

Handlebars.registerHelper("json", (context: unknown) => new Handlebars.SafeString(JSON.stringify(context, null, 2)));

/** Errors name the step they happened in. */
const failAs = (step: string) => (message: string) => new NonRetriableError(`${step}: ${message}`);
const fail = failAs("Google Calendar");
const DAY = 86_400_000;

/** The step's settings with the variables filled in and the times worked out. The Google Meet step uses it too. */
export function buildCalendarRequest(config: GoogleCalendarData, context: WorkflowContext, now: number, stepName = "Google Calendar"): CalendarRequest {
    const { operation, calendarId, timeZone: zone } = config;
    const fail = failAs(stepName);

    // Titles and descriptions are plain text, so HTML escaping is turned off.
    const render = (template: string) => Handlebars.compile(template, { noEscape: true })(context).trim();
    /** For settings where an empty variable would silently do the wrong thing. */
    const filled = (template: string, what: string) => {
        const value = render(template);
        if (!value && template.trim()) throw fail(`The ${what} came out empty. Check the variable you used.`);
        return value;
    };
    const when = (template: string, what: string): When | null => {
        const value = filled(template, what);
        if (!value) return null;
        const read = parseWhen(value, { zone, now });
        if (!read) throw fail(`The ${what} "${value.slice(0, 60)}" is not a date or time it understands. ${WHEN_HINT}`);
        return read;
    };
    const eventId = () => {
        const value = filled(config.calendarEvent, "event");
        const id = parseEventId(value);
        if (!id) throw fail(`"${value.slice(0, 80)}" is not an event id or link.`);
        return id;
    };
    const guests = () => {
        const { emails, invalid } = parseGuests(filled(config.guests, "guest list"));
        if (invalid.length) throw fail(`"${invalid[0].slice(0, 60)}" is not an email address.`);
        if (emails.length > MAX_GUESTS) throw fail(`Invite at most ${MAX_GUESTS} people.`);
        return emails;
    };

    if (operation === "delete") return { operation, calendarId, eventId: eventId(), notify: config.notify };

    if (operation === "find") {
        const midnight = (date: string) => instantOf(date, 0, 0, 0, zone);
        const today = dateOf(now, zone);
        let timeMin = now;
        let timeMax = now + (config.range === "month" ? 30 : 7) * DAY;
        if (config.range === "today" || config.range === "tomorrow") {
            const date = addDays(today, config.range === "today" ? 0 : 1);
            timeMin = midnight(date);
            timeMax = midnight(addDays(date, 1));
        } else if (config.range === "custom") {
            const from = when(config.from, "\"from\" date");
            const to = when(config.to, "\"to\" date");
            if (!from || !to) throw fail("Say where to start and stop looking.");
            timeMin = from.allDay ? midnight(from.date) : from.at;
            timeMax = to.allDay ? midnight(addDays(to.date, 1)) : to.at;
            if (timeMax <= timeMin) throw fail("The search ends before it starts.");
        }
        return { operation, calendarId, zone, timeMin, timeMax, search: render(config.search), limit: config.limit };
    }

    const change = {
        calendarId,
        zone,
        location: render(config.location),
        description: render(config.description),
        guests: guests(),
        notify: config.notify,
        meet: config.meet,
    };

    if (operation === "create") {
        const title = filled(config.title, "title");
        const start = when(config.start, "start");
        if (!title || !start) throw fail("A new event needs a title and a start.");
        const span = eventSpan(start, when(config.end, "end"), config.length);
        if ("error" in span) throw fail(span.error);
        return { operation, ...change, title, span };
    }

    return { operation, ...change, eventId: eventId(), title: filled(config.title, "title"), start: when(config.start, "start"), end: when(config.end, "end") };
}

export const googleCalendarExecutor: NodeExecutor = (params) =>
    withNodeStatus(params.step, params.nodeId, "The Google Calendar step failed", async () => {
        const { data, nodeId, workflowId, context, step, report } = params;
        const config = toGoogleCalendarData(data);
        if (!config.variableName) throw fail("Name the result in the step's settings.");

        // What was asked, in the words used ("in 2 hours"). The result holds the times Google saved.
        const asked = (template: string) => Handlebars.compile(template, { noEscape: true })(context).trim();
        const { operation } = config;
        const settings: [string, string][] = operation === "find"
            ? [["when", config.range === "custom" ? `${asked(config.from)} to ${asked(config.to)}` : CALENDAR_RANGES[config.range]], ["search", asked(config.search)]]
            : operation === "delete"
                ? [["event", asked(config.calendarEvent)]]
                : [["event", operation === "update" ? asked(config.calendarEvent) : ""], ["title", asked(config.title)], ["start", asked(config.start)], ["end", asked(config.end)], ["guests", asked(config.guests)]];
        report?.({
            input: {
                operation: CALENDAR_OPERATIONS[operation],
                calendar: config.calendarName || config.calendarId,
                ...Object.fromEntries(settings.filter(([, value]) => value)),
            },
        });

        // Chosen in a step of its own, so that every try at creating sends the same id and Google makes one event.
        const newEventId = operation === "create"
            ? await step.run(`google-calendar-id-${nodeId}`, () => randomBytes(16).toString("hex"))
            : "";

        const result = await step.run(`google-calendar-${nodeId}`, async () => {
            // Settings are checked and dates read here, where it happens once: Inngest runs the code outside
            // steps again after every later step, when "tomorrow" or "now" would mean something else.
            const problem = calendarProblem(config);
            if (problem) throw fail(problem.message);
            const request = buildCalendarRequest(config, context, Date.now());
            const { userId } = await prisma.workFlow.findUniqueOrThrow({ where: { id: workflowId }, select: { userId: true } });
            const token = await getGoogleAccessToken(userId, CALENDAR_SCOPE, "Connect Google and allow Calendar access in the Google Calendar step.");
            return runCalendarOperation(token, request, newEventId);
        });
        return { ...context, [config.variableName]: result };
    });
