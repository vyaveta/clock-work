import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { hasSecret, withoutSecrets } from "./lib/secrets"

const HIDDEN = "(a password or key)"
// Made up, in the shape of the real ones.
const KEY = "gsk_a1B2c3D4e5F6g7H8i9J0k1L2"

describe("passwords and keys in what is said", () => {
  for (const [said, wanted] of Object.entries({
    [`my groq key is ${KEY}`]: `my groq key is ${HIDDEN}`,
    [`type ${KEY} in the name`]: `type ${HIDDEN} in the name`,
    "use postgresql://ada:hunter2@db.example.com/app": `use ${HIDDEN}`,
    "it is x7Kq29vLm4Zt8Rb3Wp6Yc1": `it is ${HIDDEN}`,
    "my password is hunter2": `my password is ${HIDDEN}`,
    "hey, my password for go Bibo is xyz333": `hey, my password for go Bibo is ${HIDDEN}`,
    "the password of my bank account: hunter2": `the password of my bank account: ${HIDDEN}`,
    "xyz333 is my password for go Bibo": `${HIDDEN} is my password for go Bibo`,
    "my pin is 4821": `my pin is ${HIDDEN}`,
    "type hunter2 in the password field": `type ${HIDDEN} in the password field`,
    "Enter correct horse battery as my new password": `Enter ${HIDDEN} as my new password`,
    "fill in the password with hunter2": `fill in the password with ${HIDDEN}`,
  }))
    it(said, () => {
      assert.equal(withoutSecrets(said), wanted)
      assert.ok(hasSecret(said))
    })

  for (const said of [
    "how do I put my key in the API key field",
    "where do i enter my api key",
    "the password is wrong",
    "add my Gemini key",
    "the password for my account is wrong",
    "what is my password",
    "where is the password for Gmail",
    "change my password",
    "what does Lease_agreement_2024_final_version.pdf say",
    "type https://docs.google.com/spreadsheets/d/1AbC2dEf3GhI4jKl5MnO6 in the link",
    "write to ada.lovelace.1815@example.com",
    "type Pika can use the whole app now in the title",
    "open workflow daily-summary-of-invoices-2026",
  ])
    it(`nothing in: ${said}`, () => assert.equal(withoutSecrets(said), said))
})
