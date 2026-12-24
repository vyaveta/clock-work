/** What a conversation with Pika can be about. */

export type Scene = {
  id: string
  name: string
  /** Where the learner finds themselves. */
  about: string
  /** Who Pika is in it, as Pika is told. */
  part: string
  /** Small things to manage in it. None for a conversation that just goes on. */
  goals: string[]
}

export const SCENES: Scene[] = [
  {
    id: "meet",
    name: "Meet someone",
    about: "The person next to you on the train says hello",
    part: "a friendly stranger who sits next to the learner on a train and starts to talk",
    goals: [
      "Say what your name is",
      "Say where you are from",
      "Ask them something about themselves",
    ],
  },
  {
    id: "food",
    name: "Order food",
    about: "You sit down in a small restaurant",
    part: "the waiter of a small restaurant, where the learner just sat down",
    goals: [
      "Order something to eat",
      "Order something to drink",
      "Ask for the bill",
    ],
  },
  {
    id: "way",
    name: "Ask the way",
    about: "You look for the station, and someone walks by",
    part: "someone from this town who walks by while the learner looks for the station",
    goals: ["Ask where the station is", "Ask how far it is", "Thank them"],
  },
  {
    id: "shop",
    name: "Go shopping",
    about: "You need something to wear",
    part: "the salesperson of a small clothes shop that the learner just came into",
    goals: [
      "Say what you are looking for",
      "Ask what it costs",
      "Buy it, or say why not",
    ],
  },
  {
    id: "hotel",
    name: "Check in",
    about: "You arrive at your hotel",
    part: "the receptionist of a hotel in which the learner booked a room",
    goals: [
      "Say that you have a booking",
      "Say how long you are staying",
      "Ask when breakfast is",
    ],
  },
  {
    id: "plans",
    name: "Make plans",
    about: "A friend has time this weekend",
    part: "a good friend of the learner who has time this weekend",
    goals: [
      "Suggest something to do",
      "Agree on a day and a time",
      "Agree on where to meet",
    ],
  },
  {
    id: "doctor",
    name: "See a doctor",
    about: "You don't feel well",
    part: "a doctor, and the learner is the patient who just came in",
    goals: ["Say what is wrong", "Say since when", "Ask what you should do"],
  },
  {
    id: "free",
    name: "Just talk",
    about: "About your day, or anything you like",
    part: "Pika, a cheerful friend who wants to hear about the learner's day and what they like",
    goals: [],
  },
]

/** As much of a conversation as the AI is reminded of. */
export const REMEMBERED = 14

export const sceneOf = (id: string) => SCENES.find((scene) => scene.id === id)
