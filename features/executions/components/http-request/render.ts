import Handlebars from "handlebars";
import { NonRetriableError } from "inngest";
import type { WorkflowContext } from "@/features/executions/types";

Handlebars.registerHelper("json", (value: unknown) => new Handlebars.SafeString(JSON.stringify(value, null, 2)));

/** What to put in place of one {{value}}, given the text before it and the expression as typed. */
type Write = (value: string, before: string, name: string) => string;

/**
 * Fills a template, handing every {{value}} to `write`. Handlebars' own escaping is for HTML: it turns
 * quotes, & and = into codes like &quot; that an API receives as typed. {{{value}}} is left exactly as it is.
 */
function fill(template: string, context: WorkflowContext, write: Write): string {
    // A marker no value can contain, so the filled-in values can be told apart from the template's own text.
    const mark = `__${crypto.randomUUID()}__`;
    // A piece of template text, as the parser builds it (its typings wrongly give `original` another type).
    const text = (value: string, loc: hbs.AST.SourceLocation) => ({ type: "ContentStatement", value, original: value, loc }) as unknown as hbs.AST.ContentStatement;
    const surround = (program?: hbs.AST.Program) => {
        if (!program) return;
        program.body = program.body.flatMap((node) => {
            const block = node as { program?: hbs.AST.Program; inverse?: hbs.AST.Program };
            surround(block.program);
            surround(block.inverse);
            const mustache = node as hbs.AST.MustacheStatement;
            if (node.type !== "MustacheStatement" || !mustache.escaped) return [node];
            const name = [mustache.path, ...mustache.params].map((part) => (part as { original?: unknown }).original).join(" ");
            return [text(`${mark}${name}${mark}`, node.loc), mustache, text(mark, node.loc)];
        });
    };

    const ast = Handlebars.parse(template);
    surround(ast);
    // [text, name, value, text, name, value, ..., text]
    const pieces = Handlebars.compile(ast, { noEscape: true })(context).split(mark);

    let result = pieces[0];
    for (let index = 1; index < pieces.length; index += 3) {
        const [name, value, after] = pieces.slice(index, index + 3);
        result += write(value, result, name) + after;
    }
    return result;
}

/**
 * The address a request goes to. A value that fills in a query parameter (after name=) is URL-encoded, so
 * "Tom & Jerry" stays one value. Anywhere else (the host, the path, a whole address) it goes in as it is.
 */
export function renderUrl(template: string, context: WorkflowContext): string {
    return fill(template, context, (value, before) => {
        const isParameterValue = before.includes("?") && !before.includes("#")
            && before.slice(Math.max(before.lastIndexOf("?"), before.lastIndexOf("&")) + 1).includes("=");
        return isParameterValue ? encodeURIComponent(value.toWellFormed()) : value;
    });
}

/** One JSON value, or several separated by commas (a list of numbers fills in that way). */
function isJson(text: string) {
    try {
        JSON.parse(`[${text}]`);
        return true;
    } catch {
        return false;
    }
}

/**
 * The JSON body of a request. Inside quotes a value is escaped for JSON, so quotes, backslashes and line
 * breaks arrive as they are. Outside quotes it has to be JSON already ({{total}}, {{json item}}), which
 * also stops a value from slipping extra fields into the body.
 */
export function renderJsonBody(template: string, context: WorkflowContext): string {
    let quoted = false;
    let read = 0;
    return fill(template, context, (value, before, name) => {
        // `before` only ever grows, so each character is looked at once.
        for (; read < before.length; read++) {
            if (quoted && before[read] === "\\") read++;
            else if (before[read] === '"') quoted = !quoted;
        }
        if (quoted) return JSON.stringify(value).slice(1, -1);
        if (isJson(value)) return value;
        throw new NonRetriableError(`Http Request Node: {{${name}}} is outside quotes in the body, but its value is not a number or JSON. Put quotes around it, or use {{json ...}}.`);
    });
}
