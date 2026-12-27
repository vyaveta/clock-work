/**
 * What Pika may do on a page by itself, what it asks about first, and what it leaves to the person. It goes by what
 * something is and what it says. Where that doesn't settle it, Pika asks: a question too many does no harm.
 *
 * A page can say it itself, with one of these words in `data-pika` on a control or around several. "free" and "ask"
 * don't make Pika delete something, or do what only the person can.
 */
import type { Control } from "./screen"

export type Care =
  /** Nothing is saved, sent or lost by it. */
  | "free"
  /** It changes or starts something, so there has to be a yes. */
  | "ask"
  /** It deletes something. Pika never does that. */
  | "never"
  /** Only the person can: pay, sign in somewhere, pick a file, type a password. */
  | "theirs"

const DELETES =
  /^(delete|remove|erase|discard|wipe|trash|ban|disconnect|unlink|revoke|throw|forget|empty (the )?(trash|bin))\b|^clear (?!(all |the )*(filters?|search|dates?|selection|tags?)\b)|\boff the list\b|\b(to|in) (the )?(trash|bin)$/i
/** Drawn in red, and still not a deletion. */
const ENDS = /^(reject|decline|stop|cancel|end)\b/i

/** Money, files to pick, and windows of other sites. Browsers only open those for a real click. */
const THEIRS =
  /^(upload|(choose|pick|add|browse) (a |your |my )?(files?|pictures?|images?|photos?)|pay|buy|purchase|upgrade|subscribe|renew|check ?out|(get|go|see|try) pro|cancel (my |the |your )?(subscription|plan|membership)|manage (billing|payments?|subscription)|reconnect|grant access|(continue|sign in|log in) with|connect (google|facebook|instagram|meta|linkedin|github))\b/i

/** Shows, opens, closes or moves something, and that is all. */
const QUIET =
  /^(open|show|hide|view|see|preview|expand|collapse|close|cancel|back|next|previous|newer|older|first|last|more|less|details|search|find|browse|filter|sort|refresh|check again|clear|select|choose|pick|go to|edit|rename|add (a|an|another)|new (workflow|plan|folder|question)|copy|zoom|fit view|undo|redo|not (now|yet)|keep|done|ok|okay|got it|continue|dismiss|play|pause|resume|shuffle|watch|read aloud|stop reading|mini player|use my time zone|page \d+|topic \d+)\b/i
/** A form is on its way with these, unless it only looks something up. */
const QUIET_SUBMIT = /^(search|find|filter|show|next|back|close|cancel)\b/i

/** In a form most buttons are part of filling it in. These do something at once. */
const LOUD =
  /^(send|post|publish|submit|save|run|execute|start|stop|invite|email|mail|approve|reject|make|mark|set|apply|sync|connect|upload|import|export|download|generate|create|build|write|queue|prepare|allow|turn|enable|disable|switch|move|fork|share|follow|following|unfollow|star|retry|resend|test|try|sign|log|leave|join|accept|decline|confirm|finish|change|replace|unban|teach|quiz|split|too hard)\b/i

/** Lists that only change what is shown. */
const VIEW =
  /^(sort|show|filter|view|order|group|look|search|per page|rows|kind of|job board)\b|\bper page$/i

/** Pressing it. */
export function careToPress(control: Control): Care {
  const { kind, name, red, mark, opens, submits, inForm, answers } = control
  if (mark === "never" || mark === "theirs") return mark
  switch (kind) {
    // A link goes somewhere, and leaving unsaved changes behind is asked about by the page.
    case "link":
      return control.leaves ? "theirs" : "free"
    // Pressing these shows something, or puts the cursor there.
    case "tab":
    case "field":
    case "list":
    case "slider":
      return "free"
    case "choice":
      return careToFill({
        ...control,
        kind: "list",
        name: control.within || name,
      })
    case "file":
    case "switch":
    case "tick box":
      return careToFill(control)
  }
  if (answers === "no") return "free"
  if (DELETES.test(name) || (red && !ENDS.test(name))) return "never"
  if (THEIRS.test(name)) return "theirs"
  if (mark) return mark
  if (answers) return "ask"
  if (opens) return "free"
  // "Share…": by custom, more is asked before anything happens.
  if (kind === "menu item" && /(…|\.{3})$/.test(name)) return "free"
  if (submits) return QUIET_SUBMIT.test(name) ? "free" : "ask"
  if (QUIET.test(name)) return "free"
  return inForm && !LOUD.test(name) ? "free" : "ask"
}

/** Writing in it, choosing from it, or turning it on or off. */
export function careToFill({
  kind,
  name,
  secret,
  mark,
  inForm,
}: Control): Care {
  if (secret || kind === "file") return "theirs"
  if (mark) return mark
  if (kind === "list") return inForm || VIEW.test(name) ? "free" : "ask"
  if (kind === "switch" || kind === "tick box")
    return inForm || /^select\b/i.test(name) ? "free" : "ask"
  return "free"
}

/* On websites, in the live browser. Anyone can have made those, so a button can say anything, in any language. */

/** Money, orders and bookings, whatever else the button says. */
const PAYS =
  /\b(pay|payment|check ?out|purchase|donate|donation|withdraw)\b|\b(place|confirm|complete|submit|send|finish) (your |my |the )?(order|booking|reservation|bid)\b|\border (now|it|this|and)\b|^(book|reserve|subscribe|upgrade|renew|bid|deposit)\b|\b(proceed|continue|go) to (buy|order)\b/i
const BUYS = /^(buy|order|shop|get)\b/i
/** The same in some other languages. What isn't here is still asked about when an AI wants to press it. */
const ELSEWHERE =
  /\b(kaufen|bezahlen|zahlungspflichtig|bestellen|abonnieren|löschen|entfernen|anmelden|acheter|payer|commander|supprimer|comprar|pagar|suscribir|eliminar|borrar|finalizar|acquista|paga|ordina|elimina|kopen|betalen|afrekenen|verwijderen|excluir|assinar)\b|购买|購買|支付|付款|结算|結算|结账|結帳|下单|下單|订购|訂購|删除|刪除|登录|登入|注册|註冊|購入|注文|削除|구매|결제|주문|삭제|खरीद|भुगतान|купить|оплатить|удалить|заказать|شراء|دفع|حذف/iu
const SIGNS =
  /^((sign|log)[ -]?(in|up|out|off|on)|register|join|create (an? |your |my )?account|continue with|(link|connect) (your |my )?account)\b/i
const SIGNS_OUT = /^(sign|log)[ -]?(out|off)\b/i
const FILES = /^(upload|attach|install)\b|\b(choose|browse|select) files?\b/i
/** What a site wants a yes to: cookies, terms, letters. */
const AGREES =
  /\b(i |we )?(accept|agree|consent|allow|terms|conditions|newsletter|marketing|offers by|contact me|keep me (posted|updated|informed))\b/i
/** No to cookies, in the ways that sites put it. */
const NO_COOKIES =
  /^((reject|decline|refuse|deny)( (all|optional|non-?essential|additional|unnecessary|cookies))+|(only|use|allow|accept)? ?(strictly )?(necessary|essential|required)( cookies)?( only)?|continue without (accepting|agreeing|consent)(ing)?)$/i
export const refusesCookies = (name: string) => NO_COOKIES.test(name)
/** It can be taken out again, and nothing is bought by it. */
const CART =
  /^(add|put|save) (it |this |item )?(to|in|into|for) (the |my |your )?(cart|bag|basket|trolley|wish ?list|favou?rites|compare|comparison|later|list)\b/i

/** Pressing it on a website. `byAi`: an AI picked it, and not the person by its name. */
export function careToPressThere(control: Control, byAi: boolean): Care {
  const { kind, name, goes } = control
  if (control.secret || kind === "file") return "theirs"
  if (kind === "field") return "free"
  if (kind === "switch" || kind === "tick box") return careToFillThere(control)
  if (DELETES.test(name)) return "never"
  if (NO_COOKIES.test(name) || CART.test(name)) return "free"
  if (PAYS.test(name) || FILES.test(name)) return "theirs"
  // Many shops call the way to a product "Buy". That only opens a page.
  if (BUYS.test(name)) return goes ? "free" : "theirs"
  // The page to sign in is one to go to. Doing it is up to the person.
  if (SIGNS.test(name)) return goes && !SIGNS_OUT.test(name) ? "free" : "theirs"
  // Links are often called after a thing, and only what they begin with says what they do.
  if (ELSEWHERE.test(goes ? name.split(/\s/)[0] : name)) return "theirs"
  if (goes) return "free"
  if (AGREES.test(name)) return "ask"
  if (control.looksUp) return "free"
  if (
    kind === "list" ||
    kind === "slider" ||
    kind === "tab" ||
    kind === "choice"
  )
    return "free"
  if (control.submits) return "ask"
  if (control.opens || QUIET.test(name)) return "free"
  return LOUD.test(name) || byAi ? "ask" : "free"
}

/** Filling something in there. Nothing is sent by it. */
export function careToFillThere({ kind, name, secret }: Control): Care {
  if (secret || kind === "file") return "theirs"
  if (kind === "switch" || kind === "tick box")
    return AGREES.test(name) || PAYS.test(name) ? "ask" : "free"
  return "free"
}

/** What an AI is told about: not what it can't use anyway. */
export const forAi = (control: Control) =>
  control.kind === "field" || careToPress(control) !== "never"
