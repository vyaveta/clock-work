/** Which part of life something belongs to, going by the words in it. Pure. */
import type { AreaId } from "../options"

const WORDS: [AreaId, RegExp][] = [
  [
    "career",
    /\b(jobs?|resume|cv|interviews?|internships?|linkedin|portfolio|career|cover letters?|recruiters?|employers?|compan(y|ies)|promotion|boss|freelance|appl(y|ications?) for (a )?(jobs?|work|roles?))\b/,
  ],
  [
    "money",
    /\b(pay|bills?|bank|budget|sav(e|ings?)|rent|loans?|debts?|tax(es)?|salary|invest(ing|ments?)?|money|refund|subscriptions?|invoices?|insurance)\b/,
  ],
  [
    "study",
    /\b(stud(y|ying|ies)|exams?|essays?|assignments?|homework|class(es)?|college|university|school|semesters?|courses?|learn(ing)?|lectures?|thesis|revis(e|ion)|chapters?|quiz(zes)?|projects?|read|practi[cs]e|tutor|degree|lab|language|python|math|maths)\b/,
  ],
  [
    "paperwork",
    /\b(licen[cs]es?|passports?|visas?|permits?|forms?|documents?|registration|register|certificates?|renew(al)?|embassy|driving|theory test|id card|papers?|appointments?)\b/,
  ],
  [
    "health",
    /\b(gym|work ?outs?|run(ning)?|jog(ging)?|walk(ing)?|yoga|swim(ming)?|doctor|dentist|sleep|drink (more )?water|diet|meds|medicines?|pills?|vitamins?|therap(y|ist)|meditat(e|ion)|exercises?|check-?up|weight|stretch(ing)?|push-?ups?|steps)\b/,
  ],
  [
    "people",
    /\b(call|mom|mum|dad|parents?|friends?|birthday|family|visit|text|grandma|grandpa|sister|brother|wife|husband|girlfriend|boyfriend|partner|wedding|gifts?|thank)\b/,
  ],
  [
    "home",
    /\b(clean(ing)?|laundry|dishes|groceries|grocery|cook(ing)?|tidy|mov(e|ing)|flat|apartment|house|room|kitchen|fix|repairs?|plants?|vacuum|trash|furniture|shopping|buy)\b/,
  ],
  [
    "fun",
    /\b(trips?|travel|hobb(y|ies)|guitar|piano|paint(ing)?|draw(ing)?|games?|movies?|concerts?|holidays?|vacation|photos?|photography|garden(ing)?|hik(e|ing)|festival)\b/,
  ],
]

export const areaOf = (text: string): AreaId => {
  const said = text.toLowerCase()
  return WORDS.find(([, words]) => words.test(said))?.[0] ?? "other"
}
