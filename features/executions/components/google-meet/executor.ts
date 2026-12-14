import { randomBytes } from "node:crypto";
import Handlebars from "handlebars";
import { NonRetriableError } from "inngest";
import type { NodeExecutor } from "@/features/executions/types";
import { withNodeStatus } from "@/features/executions/lib/node-status";
import { getGoogleAccessToken } from "@/features/google/access-token";
import prisma from "@/lib/db";
import { createEvent, type CalendarRequest } from "../google-calendar/calendar-api";
import { buildCalendarRequest } from "../google-calendar/executor";
import { CALENDAR_SCOPE } from "../google-sheets/scope";
import { meetProblem, meetingEvent, toGoogleMeetData } from "./config";

const fail = (message: string) => new NonRetriableError(`Google Meet: ${message}`);

export const googleMeetExecutor: NodeExecutor = (params) =>
    withNodeStatus(params.step, params.nodeId, "The Google Meet step failed", async () => {
        const { data, nodeId, workflowId, context, step, report } = params;
        const config = toGoogleMeetData(data);
        if (!config.variableName) throw fail("Name the result in the step's settings.");

        // What was asked, in the words used ("tomorrow 3pm"). The result holds the times Google saved.
        const asked = (template: string) => Handlebars.compile(template, { noEscape: true })(context).trim();
        const settings = { title: asked(config.title), start: asked(config.start), length: `${config.length} minutes`, guests: asked(config.guests) };
        report?.({ input: Object.fromEntries(Object.entries(settings).filter(([, value]) => value)) });

        // Chosen in a step of its own, so that every try sends the same id and Google makes one event.
        const eventId = await step.run(`google-meet-id-${nodeId}`, () => randomBytes(16).toString("hex"));

        const meeting = await step.run(`google-meet-${nodeId}`, async () => {
            // Checked and read here, where it happens once: "tomorrow" would mean something else in a later replay.
            const problem = meetProblem(config);
            if (problem) throw fail(problem.message);
            const request = buildCalendarRequest(meetingEvent(config), context, Date.now(), "Google Meet") as Extract<CalendarRequest, { operation: "create" }>;

            const { userId } = await prisma.workFlow.findUniqueOrThrow({ where: { id: workflowId }, select: { userId: true } });
            const token = await getGoogleAccessToken(userId, CALENDAR_SCOPE, "Connect Google and allow Calendar access in the Google Meet step.");
            const { meetLink, start, end, title, link, id, guests } = await createEvent(token, { ...request, eventId });
            // Not handed on without a link. The event is saved by now, so trying again only reads it.
            if (!meetLink) throw new Error("Google Meet: Google saved the event but gave no Meet link. Check that this account can use Google Meet.");
            return { meetLink, start, end, title, link, id, guests };
        });

        return { ...context, [config.variableName]: meeting };
    });
