/** Passwords and keys that someone types or says to Pika. They are never passed on to an AI. */
import { typesOfSecret } from "@/features/credentials/credential-types"

/** "sk-…", a long mix of letters and numbers, or the address of a database with its password. */
function isKey(word: string) {
  if (/^[a-z][a-z\d+.-]*:\/\/[^\s:/@]*:[^\s@]+@/i.test(word)) return true
  if (word.length < 20) return false
  const mixed = word.match(/[a-z](?=\d)|\d(?=[a-z])/gi)?.length ?? 0
  return typesOfSecret(word).length > 0 || (!word.includes("/") && mixed > 3)
}

const NAME =
  "(?:password|passwd|pwd|passcode|passphrase|pin code|pin|api key|secret key|access token)"
/**
 * "Type hunter2 in the password", "the password is hunter2", "my password for Goibibo is hunter2", and "hunter2 is my
 * password".
 */
const SAID = [
  new RegExp(
    `\\b(?:type|enter|put|write|paste|fill)\\s+(?:in\\s+)?(.+?)\\s+(?:in|into|as|for|under)\\s+(?:\\S+\\s+){0,3}?${NAME}\\b`,
    "gi"
  ),
  new RegExp(`\\b${NAME}\\s*(?:field\\s+)?(?:is|to|with|:|=)\\s*(\\S+)`, "gi"),
  new RegExp(
    `\\b${NAME}\\s+(?:for|of|to|on|at|in)\\s+(?:\\S+\\s+){0,5}?\\S+?\\s*(?:\\bis|:|=)\\s+(\\S+)`,
    "gi"
  ),
  new RegExp(
    `(\\S+)\\s+is\\s+(?:my|the|our)\\s+(?:\\S+\\s+){0,3}?${NAME}\\b`,
    "gi"
  ),
]
/** "Put my key in the API key field" has no key in it, and neither has "the password is wrong". */
const PLAIN =
  /^(?:(?:my|the|a|an|new|your|own|it|this|that|one|key|keys|password|token|text|something|nothing|not|wrong|incorrect|missing|empty|invalid|required|too|weak|rejected|be|in|on|for|of|work|working|use|add|change|reset|see|show|hide|where|what|whats|which|who|how|here|there|and|saved|stored|kept|safe|used|asked|needed)[\s.,!?]*)+$/i

const HIDDEN = "(a password or key)"

/** The same without what has to stay with them. */
export function withoutSecrets(text: string): string {
  let kept = text.replace(/\S+/g, (word) => (isKey(word) ? HIDDEN : word))
  for (const pattern of SAID)
    kept = kept.replace(pattern, (all: string, secret: string) =>
      PLAIN.test(secret) || secret.includes(HIDDEN)
        ? all
        : all.replace(secret, () => HIDDEN)
    )
  return kept
}

export const hasSecret = (text: string) => withoutSecrets(text) !== text
