/** Which currency someone probably uses, from the time zone of their device. They can change it. Pure. */
import { DEFAULT_CURRENCY } from "../options"

const ZONES: [RegExp, string][] = [
  [/^Asia\/(Kolkata|Calcutta)$/, "INR"],
  [/^Asia\/(Dubai|Muscat)$/, "AED"],
  [/^Asia\/Riyadh$/, "SAR"],
  [/^Asia\/Singapore$/, "SGD"],
  [/^Asia\/Tokyo$/, "JPY"],
  [/^Europe\/(London|Belfast|Jersey|Guernsey|Isle_of_Man)$/, "GBP"],
  [/^Europe\/Zurich$/, "CHF"],
  [/^Europe\/Stockholm$/, "SEK"],
  [/^Europe\/Oslo$/, "NOK"],
  [/^Europe\/Copenhagen$/, "DKK"],
  [/^Europe\/Warsaw$/, "PLN"],
  [
    /^Europe\/(Amsterdam|Athens|Berlin|Bratislava|Brussels|Dublin|Helsinki|Lisbon|Ljubljana|Luxembourg|Madrid|Malta|Paris|Riga|Rome|Tallinn|Vienna|Vilnius|Zagreb)$/,
    "EUR",
  ],
  [/^Australia\//, "AUD"],
  [/^Pacific\/Auckland$/, "NZD"],
  [
    /^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns|Regina)$/,
    "CAD",
  ],
  [
    /^America\/(New_York|Chicago|Denver|Phoenix|Los_Angeles|Anchorage|Detroit|Indiana\/.+|Kentucky\/.+|Boise)$|^Pacific\/Honolulu$/,
    "USD",
  ],
]

export const currencyOf = (zone: string) =>
  ZONES.find(([pattern]) => pattern.test(zone))?.[1] ?? DEFAULT_CURRENCY
