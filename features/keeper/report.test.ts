import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { withoutKeys } from "@/lib/sentry-report"

describe("what a report for Sentry may have in it", () => {
  const report = (url: string) => ({
    message: "It broke",
    request: {
      url,
      data: '{"proof":"abc"}',
      cookies: { session: "token" },
      headers: {
        Cookie: "session=token",
        authorization: "Bearer x",
        host: "a",
      },
    },
  })

  it("never has what signs someone in", () => {
    const { request, message } = withoutKeys(report("https://a.app/workflows"))
    assert.deepEqual(request, {
      url: "https://a.app/workflows",
      data: '{"proof":"abc"}',
      headers: { host: "a" },
    })
    assert.equal(message, "It broke")
  })

  it("has nothing that was sent to Secret Keeper", () => {
    const sent = withoutKeys(report("https://a.app/api/secret-keeper"))
    assert.ok(!JSON.stringify(sent).includes("proof"))
  })

  it("is fine without a request", () => {
    assert.deepEqual(withoutKeys({}), {})
  })
})
