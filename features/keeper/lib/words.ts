/** Comparing words that people type in a hurry. Pure, and without an AI. */

/** "Go Bibo" and "go-bibo" are both "gobibo". */
export const squeeze = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, "")

/** Letters that have to change, be added, left out or swapped to get from one to the other. */
export function distance(one: string, other: string): number {
  const a = [...one]
  const b = [...other]
  let before: number[] = []
  let last = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + same)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        row[j] = Math.min(row[j], before[j - 2] + 1)
    }
    before = last
    last = row
  }
  return last[b.length]
}

/** Typos that are forgiven in a word this long. In a short one, another letter is another word. */
const forgiven = (length: number) =>
  length < 5 ? 0 : length < 8 ? 1 : length < 12 ? 2 : 3

/** From 0 to 1. Zero when it is more than a typo. */
export function likeness(one: string, other: string): number {
  if (one === other) return one ? 1 : 0
  const length = Math.max(one.length, other.length)
  const most = forgiven(Math.min(one.length, other.length))
  if (!most || Math.abs(one.length - other.length) > most) return 0
  const steps = distance(one, other)
  return steps <= most ? 1 - steps / length : 0
}

/** Services people have a password for, as they write themselves. Only used here, to put a typo right. */
const KNOWN =
  `Adobe, Agoda, Airbnb, Airtel, AliExpress, Amazon, Apple, Asana, Atlassian, Axis Bank, BigBasket, Binance, Bitbucket, Bitwarden, Blinkit, Booking.com, BookMyShow, BSNL, Canara Bank, Canva, ChatGPT, Chess.com, Claude, Cleartrip, Cloudflare, Codecademy, Coinbase, Coursera, Cricbuzz, Cult.fit, DigiLocker, DigitalOcean, Discord, Disney+, Docker, Dropbox, Duolingo, eBay, Epic Games, Etsy, Evernote, Expedia, Facebook, Federal Bank, Figma, Fiverr, Flipkart, Freelancer, GitHub, GitLab, Glassdoor, Gmail, GoDaddy, Goibibo, Google, Google Pay, Grammarly, Groww, HackerRank, HDFC Bank, Heroku, Hostinger, Hotstar, Hulu, ICICI Bank, Ikea, Indeed, IndiGo, Instagram, IRCTC, Jio, Kaggle, Kindle, Kotak, LeetCode, LinkedIn, MakeMyTrip, Medium, Meesho, Microsoft, MongoDB, Myntra, Naukri, Neon, Netflix, Netlify, Notion, npm, Nykaa, Ola, OpenAI, Outlook, Paytm, PayPal, Pharmeasy, PhonePe, Pinterest, PlayStation, Postman, Practo, Prime Video, Quora, Rapido, Razorpay, redBus, Reddit, Roblox, Salesforce, SBI, Shopify, Shopsy, Signal, Skype, Slack, Snapchat, SonyLIV, Spotify, Stack Overflow, Steam, Stripe, Supabase, Swiggy, Telegram, TikTok, Trello, Tumblr, Twitch, Twitter, Uber, Udemy, Unacademy, Upstox, Upwork, Vercel, Vodafone, WhatsApp, Wikipedia, WordPress, Xbox, Yahoo, YouTube, Zepto, Zerodha, Zomato, Zoom`
    .split(",")
    .map((name) => name.trim())
    .map((name) => ({ name, plain: squeeze(name) }))

/** "Go bibo" is Goibibo, and "gmial" is Gmail. Null when it is none of them, or could be two. */
export function knownName(written: string): string | null {
  const plain = squeeze(written)
  const exact = KNOWN.find((one) => one.plain === plain)
  if (exact) return exact.name
  const close = KNOWN.map(({ name, plain: known }) => ({
    name,
    like: likeness(plain, known),
  }))
    .filter(({ like }) => like > 0)
    .sort((a, b) => b.like - a.like)
  return close.length && close[0].like > (close[1]?.like ?? 0)
    ? close[0].name
    : null
}
