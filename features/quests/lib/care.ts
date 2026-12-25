/**
 * Noticing when someone may be in danger. These are plain statements, which are answered without asking an AI first.
 * For anything less clear, and for other languages, the AI is told to look out for it. Pure.
 */

const DANGER = [
  /\bkill(ing)? my ?self\b/,
  /\b(end|ending|take|taking) my (own )?life\b/,
  /\b(end|ending) it all\b/,
  /\bsuicidal\b/,
  /\b(commit|committing|think(ing)? (about|of)|thoughts (about|of)|considering) suicide\b/,
  /\b(want(ed|ing)? to|wanna|wish i could) (just )?die\b(?! (of|from|laughing|when)\b)/,
  /\bwish i (was|were) dead\b/,
  /\b(don'?t|do not|no longer) (want to|wanna) (live|be alive|exist|wake up)\b(?! (in|with|at|here|there|alone)\b)/,
  /\bbetter off (dead|without me)\b/,
  /\bno reason (left )?to (live|go on)\b/,
  /\b(want(ed|ing)? to|wanna|going to|urge to|think(ing)? (about|of)) (hurt(ing)?|harm(ing)?|cut(ting)?) my ?self\b/,
  /\b(been|keep|started) (hurting|harming|cutting) my ?self\b(?! some)/,
  /\bself[- ]?harm(ing)?\b/,
]

export const needsCare = (text: string) => {
  const said = text.toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, " ")
  return DANGER.some((words) => words.test(said))
}

/** Free helplines by country, by phone or chat. */
export const HELPLINES = "https://findahelpline.com"

export const CARE_ANSWER =
  "I'm really glad you told me. This matters more than any list, and you don't have to carry it alone. Please talk to someone now: a person you trust, or a helpline. Find A Helpline shows free ones in your country, by phone or by chat. If you are in danger right now, call your local emergency number."
