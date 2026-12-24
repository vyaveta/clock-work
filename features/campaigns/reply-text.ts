/**
 * Reads what a company wrote back: their own words without the email quoted under them, and whether they want to talk,
 * said no, or only a machine answered. Plain word rules, so nothing a company writes goes to an AI, it costs nothing and
 * it works without a key. They read English, get most answers right, and call anything they are unsure of "Replied"; the
 * person can correct it on the campaign page. Pure. The tests are in replies.test.ts. See documentation/JOB_REPLIES.md.
 */

/** One kind of quotation mark, space and line break, and no invisible characters. */
const plain = (text: string) => text
    .replace(/\r\n?/g, "\n")
    .replace(/[\u2018\u2019\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D]/g, "\"")
    .replace(/[\u00A0\u202F]/g, " ")
    .replace(/[\u200B-\u200F\u2060\uFEFF]/g, "");

const squash = (text: string) => plain(text).toLowerCase().replace(/\s+/g, " ").trim();

// "On Mon, 21 Dec 2026 at 10:00, Jane Doe <jane@example.com> wrote:", in the languages mail apps write it in.
const WROTE = /^(?:(?:on|le|el|em|il|dnia|w dniu)\b.{4,260}|.{0,80}[^\s<>@]+@[^\s<>]+.{0,40})\b(?:wrote|a écrit|escribió|escreveu|ha scritto|napisał(?:\(a\))?)\s*:?$/i;
// German, Dutch and the Scandinavian languages put the verb before the name.
const WROTE_FIRST = /^(?:am|op|den|på)\b.{4,160}\b(?:schrieb|schreef|skrev)\b.{2,160}:$/i;
const SEPARATOR = /^[-_*=\s]*(?:original message|original appointment|forwarded message|ursprüngliche nachricht|message d'origine|mensaje original|messaggio originale|oorspronkelijk bericht)[-_*=:\s]*$/i;
// Outlook puts the header of the quoted email in front of it, one line each or all on one.
const HEADER_FROM = /^[*_]*(?:from|von|de|da|van|från|fra)\s*:[*_]*\s*\S/i;
const HEADER_NEXT = /^[*_]*(?:sent|date|to|cc|subject|gesendet|datum|an|betreff|envoyé|à|objet|enviado|fecha|para|asunto|assunto|data|inviato|oggetto|verzonden|aan|onderwerp)\s*:/i;
const HEADER_LINE = /^from:.{3,200}\b(?:sent|date):.{3,}/i;
const DEVICE = /^(?:sent from my|sent from (?:outlook|yahoo|mail)|get outlook for|sent via)\b/i;

/** How many lines from here say "… wrote:" (mail apps break a long one over two or three), or 0. */
function wroteAt(lines: string[], index: number) {
    let text = "";
    for (let count = 1; count <= 3 && index + count <= lines.length; count++) {
        const line = lines[index + count - 1].trim();
        if (!line) return 0;
        text = text ? `${text} ${line}` : line;
        if (WROTE.test(text) || WROTE_FIRST.test(text)) return count;
    }
    return 0;
}

/**
 * What the sender of an answer wrote themselves. Mail apps put the email that is answered underneath, and that is our
 * own email: it asks for a call and an interview, so leaving it in would make every answer look like good news. It is
 * found by the marks mail apps use, and line by line by comparing with `sent`, the email that was answered.
 */
export function ownWords(body: string, sent = "") {
    const lines = plain(body).split("\n");
    const known = squash(sent);
    const kept: string[] = [];
    for (let index = 0; index < lines.length; index++) {
        const line = lines[index].trim();
        if (line.startsWith(">") || DEVICE.test(line)) continue;
        // "-- " starts a signature.
        if (line === "--" || SEPARATOR.test(line) || HEADER_LINE.test(line)) break;
        if (HEADER_FROM.test(line) && lines.slice(index + 1, index + 4).some((next) => HEADER_NEXT.test(next.trim()))) break;
        const wrote = wroteAt(lines, index);
        if (wrote) {
            // Where every quoted line is marked with ">", an answer can go on below or between them. Elsewhere the rest is the quote.
            const next = lines.slice(index + wrote).find((later) => later.trim());
            if (!next?.trim().startsWith(">")) break;
            index += wrote - 1;
            continue;
        }
        if (line.length >= 25 && known.includes(squash(line))) continue;
        kept.push(line);
    }
    return kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const GREETING = /^(?:dear|hi|hello|hey|greetings|good (?:morning|afternoon|evening|day))\b(?:(?:\s+[^\s,.!?:]+){0,4}\s*[,.!:]|(?:\s+[^\s,.!?:]+){0,2})$/i;

/** The first words of an answer on one line, for the campaign page. A greeting on a line of its own is left out. */
export function excerptOf(words: string, max = 280) {
    const lines = plain(words).split("\n").map((line) => line.trim()).filter(Boolean);
    if (lines.length > 1 && GREETING.test(lines[0])) lines.shift();
    const text = lines.join(" ").replace(/\s+/g, " ");
    return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** "won't" as "will not" and "you're" as "you are", so a rule needs one form of each. */
const longForms = (text: string) => text
    .replace(/\bwon't\b/g, "will not")
    .replace(/\bcan't\b/g, "can not")
    .replace(/\blet's\b/g, "let us")
    .replace(/n't\b/g, " not")
    .replace(/'re\b/g, " are")
    .replace(/'ve\b/g, " have")
    .replace(/'ll\b/g, " will")
    .replace(/'d\b/g, " would")
    .replace(/\bi'm\b/g, "i am");

/** Lower-case sentences. Lines broken by the mail app are joined again; an empty line ends a sentence. */
const sentencesOf = (text: string) => longForms(plain(text).toLowerCase())
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.replace(/\s*\n\s*/g, " ").trim())
    .flatMap((paragraph) => paragraph.split(/(?<=[.!?])\s+/))
    .filter(Boolean);

// "If your profile is suitable we will schedule an interview" and "Shortlisted candidates will be called" are in every
// acknowledgement. They say what may happen to anyone, not what happened to this application.
const MAYBE = /\b(?:if|in case|should|once|when|whether|unless|as soon as)\b.{0,60}\b(?:short-?list\w*|select(?:ed|ion)|suitab\w+|match(?:es|ing|ed)?|fits?|successful|unsuccessful|requirements?|qualif\w+|considered|not hear\w*)\b/;
const ANYONE = /\b(?:short-?listed|selected|successful|suitable|qualified) (?:candidates?|applicants?|profiles?|applications?|individuals)\b.{0,30}\b(?:will|would|shall|may|are|get)\b/;
// "How soon can you join?" and "available to start in January" ask about a first day at work, not about a call.
const START_DATE = /\b(?:how (?:soon|quickly|early|fast)|when|earliest|by when)\b.{0,30}\b(?:join|start)\b|\b(?:available|free|able|possible|can (?:you|u)) (?:to )?(?:join|start|relocate)(?: us)?\b(?! (?:a|the|our|on|at|for|over)\b)|\bnotice period\b|\bjoining (?:date|time)\b/;

const DAY = String.raw`(?:today|tonight|tomorrow|this week|next week|this evening|this afternoon|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?|\d{1,2}(?:[:.]\d\d)? ?(?:am|pm))`;
const MEET = String.raw`(?:call|interview|meeting|meet|chat|discuss|discussion|conversation|talk|speak|connect|zoom|teams|have a (?:\w+ )?word)`;
const JOB = String.raw`(?:position|role|vacancy|opening|job|opportunity|requisition|requirement|post)`;
const PAPERS = String.raw`(?:application|candidature|candidacy|profile|resume|cv)`;
const NOT = String.raw`\b(?:not|cannot|unable to|no longer)\b`;
const rule = (source: string) => new RegExp(source);

/** They said no to this application. */
const DECLINED = [
    /\bregret to (?:inform|advise|say|tell)\b/,
    /\bwe regret (?:that )?(?:we|your|you)\b(?!.{0,50}\b(?:reply|respond|answer|contact|individual\w*)\b)/,
    // "will not be moving forward with your application", "decided not to take it further"
    rule(String.raw`(?:${NOT}|\bdecided against\b).{0,40}\b(?:mov(?:e|ing)|go(?:ing)?|proceed(?:ing)?|progress(?:ing)?|tak(?:e|ing)|advanc(?:e|ing)|continu(?:e|ing)|pursu(?:e|ing))\b.{0,40}\b(?:forward|ahead|further|with you|your ${PAPERS})\b`),
    /\bnot (?:be )?(?:able to )?(?:proceed(?:ing)?|progress(?:ing)?)\b(?!.{0,15}\b(?:without|until|unless)\b)/,
    rule(String.raw`${NOT}.{0,15}\b(?:offer you|take you on)\b`),
    // "decided to pursue other candidates", "went with someone else", "we already hired someone"
    /\b(?:mov(?:e|ed|ing)|go(?:ing|ne)?|went|proceed(?:ed|ing)?|continu(?:e|ed|ing)|pursu(?:e|ed|ing)|decided on|chos(?:e|en)|selected|hired|offered|filled)\b.{0,50}\b(?:other|another|different|internal) (?:\w+ ){0,2}(?:candidates?|applicants?|profiles?|person)\b/,
    /\b(?:mov(?:e|ed|ing)|go(?:ing|ne)?|went|proceed(?:ed|ing)?)\b.{0,30}\bwith (?:someone else|candidates? (?:who|whose|from)|(?:a|an|one) (?:\w+ )?candidate\b(?! like you))/,
    /\bcandidates? (?:who|whose)\b.{0,60}\b(?:more closely|closely|closer|better)\b/,
    /\b(?:already|have|has|just) (?:hired|found|selected|chosen|offered|onboarded)\b.{0,30}\b(?:someone|somebody|candidate|person|it to)\b/,
    /\b(?:a|in a|another) different direction\b|\ba no from\b|\bnot interested\b/,
    /\b(?:we will|i will|have to) pass\b(?=\s*(?:[.,!]|$|for now|this time|on this))/,
    rule(String.raw`${NOT}(?! yet)(?:.{0,20}\b(?:been|be|were|was|to|currently))? ?\b(?:short-?listed|selected|chosen|successful|considering|consider(?:ed)?)\b`),
    // It doesn't fit, or they want someone else.
    rule(String.raw`\b${PAPERS}\b.{0,40}\b(?:unsuccessful|rejected|declined|turned down|not (?:suitable|relevant|matching|a match|a fit))\b`),
    /^not (?:suitable|relevant|matching|a (?:match|fit))\b|\bunsuccessful\b.{0,30}\b(?:application|on this occasion|this time)\b/,
    rule(String.raw`${NOT}.{0,20}\b(?:right|good|suitable|perfect|ideal|strong|exact|best|a) (?:fit|match)\b`),
    /\b(?:do|does|did) not\b.{0,15}\b(?:match|meet|fit|suit)\b.{0,40}\b(?:requirements?|criteria|needs?|role|position|looking for)\b/,
    rule(String.raw`${NOT}.{0,15}\bwhat we (?:are|were) (?:looking for|after)\b`),
    /\bonly (?:looking for|considering|hiring)\b|\blooking for\b.{0,30}\b(?:more (?:senior|experienced?)|with (?:more|at least))\b/,
    /\b(?:sorry|unfortunately)\b.{0,60}\b(?:need|needs|require|requires|looking for|only)\b.{0,50}\b(?:years?|yrs?|experience|exp|joiners?|locals?)\b/,
    /\b(?:best of luck|best wishes|good luck|all the best|every success|the best|success)\b.{0,50}\b(?:job search|search|future|endeavou?rs?|career|elsewhere)\b/,
];

/** The door is closed for now: the job is gone, or there is none. An offer to talk about another role still wins. */
const CLOSED = [
    rule(String.raw`\b${JOB}s?\b.{0,40}\b(?:filled|closed|on hold|cancell?ed|withdrawn|no longer (?:open|available|active|vacant|accepting)|not (?:open|available|active|vacant))\b`),
    rule(String.raw`\b(?:filled|closed) (?:internally|(?:this|that|the) (?:internally|one|seat|${JOB}))\b`),
    /\b(?:this|that|it|one)\b.{0,15}\b(?:been|is|was|got|already) (?:already |now )?filled\b/,
    /\b(?:no|not have (?:any|an?)|not any) (?:[\w-]+ ){0,2}(?:openings?|vacanc(?:y|ies)|positions?|roles?|requirements?|opportunit(?:y|ies))\b/,
    /\b(?:not|no longer) (?:currently |actively |presently )?(?:hiring|recruiting|accepting applications)\b|\bnot hire\b(?!.{0,20}\b(?:through|via|by|directly|over)\b)/,
    /\b(?:completed|finished|concluded|closed|paused|frozen|stopped)\b.{0,20}\b(?:hiring|recruitment|recruiting|selection process)\b|\bhiring (?:freeze|is (?:frozen|paused|on hold|closed))\b/,
    /\b(?:keep|kept|retain|save|hold|store)\b.{0,15}\b(?:resume|cv|profile|details|application|information)\b.{0,30}\b(?:on file|on record|in (?:our|the) (?:database|records?|files?|system|talent pool)|for (?:any )?(?:future|upcoming|later))\b|\bkeep you in mind\b/,
];

/** An invitation in so many words, or a test or another next step. Trusted even in a message a system sent. */
const INVITED = [
    /\b(?:schedul(?:e|ed|ing)|set(?:ting)? up|arrang(?:e|ed|ing)|book(?:ed)?|fix(?:ed)?|organi[sz](?:e|ed))\b.{0,50}\b(?:interview|call|meeting|chat|discussion|conversation|round|slot)\b/,
    /\b(?:interview|call|meeting|discussion|round)\b.{0,30}\b(?:is|are|was|has been) (?:now )?(?:scheduled|confirmed|set|arranged|booked|fixed|planned)\b/,
    /\binvit(?:e|ed|ing|ation)\b.{0,50}\b(?:interview|call|meeting|chat|discussion|round|assessment|test|office)\b/,
    /\binterview\b.{0,20}\binvit(?:e|ation)\b|^interview\s*[:–-]|\binterview (?:details|schedule|link|venue|slots?|date|timings?)\b/,
    /\b(?:attend|appear for|join)\b.{0,20}\binterview\b|\bcleared\b.{0,30}\b(?:round|screening|stage|test|interview)\b/,
    rule(String.raw`\b(?:are|would|will) you(?: be)?\b.{0,20}\b(?:available|free|around)\b.{0,50}\b(?:${MEET}|${DAY})\b`),
    /\bjoin\b.{0,20}\b(?:meeting|call|discussion|session)\b|\bjoin (?:(?:the|this|below|given|following|using|via|from) )*link\b/,
    /\b(?:complete|take|attempt|finish|solve|submit)\b.{0,40}\b(?:assessment|assignment|coding (?:test|challenge|round|task)|online test|aptitude test|take-home|case study|hackerrank|codility|hackerearth)\b/,
    /\b(?:you|profile|resume|cv|application|candidature)\b.{0,30}\b(?:has been|have been|been|are|is|were|was|got) (?:short-?listed|selected)\b|\b(?:short-?listed|selected) (?:you|your)\b/,
    /\b(?:mov(?:e|ed|ing)|tak(?:e|ing)|proceed(?:ing)?|progress(?:ed|ing)?|advanc(?:e|ed|ing)|qualified|through)\b.{0,40}\b(?:next|first|second|final|technical|hr) (?:round|stage)\b/,
    /\b(?:pleased|happy|delighted|like) to (?:offer|extend an offer)\b|\boffer letter\b/,
    /\b(?:calendly\.com|cal\.com\/|calendar\.app\.google|calendar\.google\.com|meet\.google\.com|zoom\.us\/|teams\.microsoft\.com|teams\.live\.com)/,
];

/** They want to talk, said the way a person says it. Too loose for an automatic message ("call me if it is urgent"). */
const TALK = [
    rule(String.raw`\b(?:available|availability|(?<!feel )free)\b.{0,50}\b(?:${MEET}|${DAY})\b`),
    /\b(?:share|send|confirm|know|provide|tell)\b.{0,30}\b(?:availability|available|convenient time|preferred time|time slots?|suitable time)\b(?!.{0,20}\bwork\b)/,
    rule(String.raw`\b(?:convenient|suitable|good) (?:time|day|slot)\b.{0,30}\b${MEET}\b`),
    // "Would Thursday 2 pm work for you?", "How about Monday?", "What time suits you?"
    rule(String.raw`\b${DAY}\b.{0,40}\b(?:works?|suits?|ok|okay|fine|good|convenient)\b.{0,15}\b(?:you|u)\b`),
    rule(String.raw`\b(?:is|how about|what about|does)\b.{0,15}\b${DAY}\b.{0,30}\?`),
    /\bwhat (?:times?|days?|slots?)\b.{0,20}\b(?:works?|suits?|good|best|convenient)\b/,
    rule(String.raw`\b(?:do (?:you|u) have|got|spare)\b.{0,25}\b(?:\d+ ?(?:minutes?|mins?)|(?:a|some|few|half an) (?:few )?(?:minutes?|mins?|moment|hour|time)|time (?:to|for|on)|time ${DAY})\b`),
    /\b(?:set up|find|block|book|schedule)\b.{0,15}\btime\b.{0,30}\b(?:you|u|us|together)\b|\bsend\b.{0,20}\binvit(?:e|ation)\b/,
    rule(String.raw`\b(?:can|could|may|shall) (?:we|i|you|u)\b.{0,30}\b(?:${MEET}|schedule|call (?:you|u|me|us)|come (?:in|to)|join)\b(?!.{0,20}\blinked ?in)|\b(?:we|i) can ${MEET}\b`),
    rule(String.raw`\b(?:let us|like to|love to|happy to|glad to|want to|wants to|keen to|interested in)\b.{0,30}\b${MEET}\b(?!.{0,20}\blinked ?in)`),
    rule(String.raw`\blook(?:ing)? forward to\b.{0,10}\b(?:meeting|speaking|talking|seeing)\b.{0,40}\b${DAY}\b`),
    /\b(?:call|ring|phone|whatsapp) (?:me|us|back)\b|\btried (?:calling|to call|to reach) you\b/,
    /\b(?:call|whatsapp|reach (?:me|us)|contact(?: (?:me|us))?) (?:on|at)\b[ :]*\+?\(?\d[\d ()-]{7,}/,
    /\b(?:will|shall)\b.{0,20}\b(?:call|ring|phone) (?:you|u)\b/,
    /\b(?:come|visit|report|be present|reach)\b.{0,30}\b(?:our|the)\b.{0,20}\boffice\b/,
    /\b(?:for an?|your|telephonic|telephone|video|phone|online|technical|personal|hr|in-person|virtual|first|initial) interview\b(?! (?:experience|process|platform|questions?|skills|feedback|preparation))/,
    /\b(?:walk-?in|face[- ]to[- ]face|f2f|telephonic|technical round|hr round|first round|(?:hiring|recruitment|interview) drive|coding (?:test|challenge|round|exercise|assignment|assessment))\b/,
];

/** They asked not to be emailed again. */
const LEAVE_ALONE = [
    /\b(?:stop|do not|never|quit)\b.{0,12}\b(?:e-?mail|mail|contact|messag|writ|spam)\w*\b.{0,15}\b(?:me|us|this (?:address|inbox|e-?mail|id))\b/,
    /\b(?:remove|take|delete)\b.{0,15}\b(?:me|us|my|our|this)\b.{0,30}\b(?:from|off)\b.{0,30}\b(?:list|database|mailing|contacts?|records?)\b/,
];

const SYSTEM_SUBJECT = /^(?:automatic reply|auto(?:mated|matic)?[- ]?(?:reply|response)|out of (?:the )?office|ooo\b|on leave\b|away from (?:the |my )?(?:office|desk)|automatische antwort|réponse automatique|respuesta automática)/i;
const SYSTEM_TEXT = [
    /\bthis is an? (?:automated|automatic|auto-?generated|system-?generated)\b/,
    /\b(?:automated|automatic|auto-?generated|system-?generated) (?:e-?mail|message|mail|response|reply|acknowledge?ment)\b/,
    /\bdo not (?:reply|respond) to this (?:e-?mail|message|mail)\b/,
    /\bthis (?:mailbox|inbox|e-?mail address|address|account) is (?:not|un)[ -]?monitored\b/,
];

/** Whether the text itself says a machine sent it. Most say so in their headers, which are read in server/reply-scan.ts. */
export const looksAutomatic = (subject: string, words: string) =>
    SYSTEM_SUBJECT.test(subject.trim().replace(/^(?:re|fwd?)\s*:\s*/i, ""))
    || sentencesOf(words).some((sentence) => SYSTEM_TEXT.some((pattern) => pattern.test(sentence)));

export type Sorted = {
    outcome: "interview" | "replied" | "rejected" | "auto";
    /** They asked to be left alone, so the address goes on the Never email list. */
    stop: boolean;
};

/**
 * What an answer comes to. `words` is what they wrote themselves (`ownWords`); `subject` is only given when it is their
 * own, not "Re:" and ours. `automatic` is for mail a system sent: only a clear yes or no counts there, and the rest is
 * an automatic reply.
 */
export function sortReply({ words, subject = "", automatic = false }: { words: string; subject?: string; automatic?: boolean }): Sorted {
    const sentences = [...sentencesOf(subject), ...sentencesOf(words.slice(0, 6000))];
    const told = sentences.filter((sentence) => !MAYBE.test(sentence) && !ANYONE.test(sentence));
    const says = (patterns: RegExp[]) => told.some((sentence) => patterns.some((pattern) => pattern.test(sentence)));
    const invites = (patterns: RegExp[]) => told.some((sentence) => !START_DATE.test(sentence) && patterns.some((pattern) => pattern.test(sentence)));

    if (automatic) {
        const outcome = says(DECLINED) || says(CLOSED) ? "rejected" : invites(INVITED) ? "interview" : "auto";
        return { outcome, stop: false };
    }
    // "Unsubscribe" on its own is a request; in a longer message it is the footer of a mailing.
    if (says(LEAVE_ALONE) || (words.length < 80 && /\bunsubscribe\b/i.test(words))) return { outcome: "rejected", stop: true };
    if (says(DECLINED)) return { outcome: "rejected", stop: false };
    if (invites([...INVITED, ...TALK])) return { outcome: "interview", stop: false };
    return { outcome: says(CLOSED) ? "rejected" : "replied", stop: false };
}

// Not "applied" or "resume" on their own: shops write "coupon applied" and "resume watching".
const APPLICATION = [
    /\b(?:applicants?|candidates?|candidature|candidacy|interviews?|curriculum vitae|vacanc(?:y|ies)|hiring|recruit(?:er|ers|ing|ment)|short-?list\w*|internships?|notice period|ctc)\b/,
    /\b(?:your|the|this|an|job) application\b|\b(?:applied|applying|apply) (?:for|to|at|with)\b/,
    /\b(?:your|the|updated|attached|a copy of your) (?:resume|cv)\b|\bjob (?:role|title|description|openings?)\b|\b(?:the|this) (?:role|position)\b/,
];

/** Whether a message names the job. A title of a few letters ("HR") would be found in anything. */
export function mentionsTitle(text: string, jobTitle: string) {
    const title = squash(jobTitle);
    return title.length >= 6 && squash(text.slice(0, 4000)).includes(title);
}

/**
 * Whether a message is about an application. For mail from the company that is not in the conversation: a shop someone
 * applied at also sends them orders and offers.
 */
export function isAboutApplication(text: string, jobTitle: string) {
    const start = squash(text.slice(0, 4000));
    return APPLICATION.some((pattern) => pattern.test(start)) || mentionsTitle(text, jobTitle);
}
