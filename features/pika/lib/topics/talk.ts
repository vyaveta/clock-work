/** Small talk, stopping, and what Pika won't do. */
import { act, say, type Understanding } from "../meaning"
import { matches, type Word } from "../text"

export function talk(words: Word[]): Understanding | null {
  if (
    matches(
      words,
      "(stop|cancel|never mind|nevermind|forget it|forget that|quit|enough|thats enough|stop it|abort|undo that|wait|hold on)",
      "(stop talking|stop speaking|be quiet|quiet|shut up|hush|silence|shh|shush)"
    )
  )
    return { kind: "stop" }
  if (
    matches(
      words,
      "(goodbye|bye|bye bye|see you|see you later|good night|goodnight|thats all|thats it|were done|im done|i am done|stop listening|go away|go to sleep|leave me alone|close pika|dismiss)"
    )
  )
    return { kind: "stop", bye: true }
  if (
    matches(
      words,
      "(mute|mute yourself|dont speak|dont talk|stop reading aloud|text only|no voice|stop voice replies|turn off your voice|turn off voice|turn off spoken replies)"
    )
  )
    return act({ do: "set_speech", with: { on: false } })
  if (
    matches(
      words,
      "(unmute|unmute yourself|talk to me|speak to me|speak|speak up|read aloud|talk again|use your voice|turn on your voice|turn on voice|turn on spoken replies|say it out loud)"
    )
  )
    return act({ do: "set_speech", with: { on: true } })

  if (
    matches(
      words,
      "(help|commands|help me)",
      "(what|which) (can|could|do) (you|i|pika) (do|say|ask|help with|ask you|help me with|tell you)",
      "(what|which) (things|commands|stuff) can (you|i) (do|say|use|ask)",
      "(show|list|tell) (me)? (the|your|all)? (all)? (commands|help|abilities|what you can do)",
      "how (do|does) (you|i|this|pika) (work|use you|use this|use pika)"
    )
  )
    return act({ do: "help", with: {} })

  if (
    matches(
      words,
      "(hi|hello|hey|yo|hiya|greetings|good morning|good afternoon|good evening) (there|again)?"
    )
  )
    return say("Hi! What would you like to do?")
  if (
    matches(
      words,
      "(thanks|thank you|cheers|thx|ty) (so much|a lot|very much|a bunch)?",
      "(great|nice|cool|awesome|perfect|excellent|brilliant|amazing) (job|work|one)?",
      "(good|well) (job|work|done|one)"
    )
  )
    return say("You're welcome.")
  if (
    matches(
      words,
      "(who|what) are you",
      "(whats|what is) your name",
      "(introduce|tell me about) yourself",
      "are you (an ai|a robot|a bot|human|real)"
    )
  )
    return say(
      "I'm Pika. I can use this app for you: open pages, press buttons, fill in forms, build workflows and play music. Connect an AI on my page and I can chat too."
    )
  if (
    matches(
      words,
      "how are you (doing|today|doing today)?",
      "(whats up|how is it going|hows it going)"
    )
  )
    return say("All good, and ready to work. What shall we do?")
  return null
}

const REFUSED =
  "(delete|remove|erase|trash|discard|get rid of|clear|wipe|destroy)"

export function refusals(words: Word[]): Understanding | null {
  if (!matches(words, `${REFUSED} {x}`, REFUSED)) return null
  return say(
    "I never delete anything, so nothing gets lost by a misheard word. On the canvas, select a step and press Delete. Anywhere else, use the item's own menu."
  )
}
