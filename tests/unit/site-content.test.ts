// ---------------------------------------------------------------------------
// tests/unit/site-content.test.ts — pure validation for the site-content
// module's advertiser logo field (2026-12-02 ended-screen work).
//
// "server-only" is stubbed before importing the production module (same
// pattern as tests/engine/engine-scoring.test.ts); everything under test is
// the shipped logic, not a re-implementation.
// ---------------------------------------------------------------------------
import { mock, describe, test, expect } from "bun:test"

mock.module("server-only", () => ({}))

const { validateAdLogoUrl, validateLogoUrl, DEFAULT_SITE_CONTENT } = await import("../../src/lib/server/site-content")

describe("site-content.validateAdLogoUrl — advertiser logo on the ended screens", () => {
  test("empty / whitespace-only clears the logo (no throw)", () => {
    expect(validateAdLogoUrl("")).toBe("")
    expect(validateAdLogoUrl("   ")).toBe("")
    expect(validateAdLogoUrl(undefined)).toBe("")
    expect(validateAdLogoUrl(null)).toBe("")
    expect(validateAdLogoUrl(42)).toBe("")
  })

  test("app-relative media paths pass through trimmed", () => {
    expect(validateAdLogoUrl("/api/media/abc123")).toBe("/api/media/abc123")
    expect(validateAdLogoUrl("  /brand/sponsor.png  ")).toBe("/brand/sponsor.png")
  })

  test("absolute http(s) URLs pass through trimmed", () => {
    expect(validateAdLogoUrl("https://sponsor.example.np/logo.png")).toBe(
      "https://sponsor.example.np/logo.png"
    )
    expect(validateAdLogoUrl("HTTP://SPONSOR.EXAMPLE/LOGO.PNG")).toBe(
      "HTTP://SPONSOR.EXAMPLE/LOGO.PNG" // case preserved, scheme accepted
    )
  })

  test("non-URL junk is rejected with a VALIDATION domain error", () => {
    for (const bad of ["javascript:alert(1)", "sponsor.png", "ftp://x/y", "data:image/png;base64,xxxx"]) {
      expect(() => validateAdLogoUrl(bad)).toThrow()
      try {
        validateAdLogoUrl(bad)
        expect.unreachable()
      } catch (e) {
        expect((e as { code?: string }).code).toBe("VALIDATION")
      }
    }
  })

  test("URLs beyond 500 characters are rejected", () => {
    const long = `/${"a".repeat(500)}`
    expect(() => validateAdLogoUrl(long)).toThrow()
  })

  test("default site content ships adLogoUrl empty (no logo until configured)", () => {
    expect(DEFAULT_SITE_CONTENT.adLogoUrl).toBe("")
  })
})

describe("site-content.validateLogoUrl — header/footer/advertiser logos share one rule", () => {
  test("empty clears; app-relative paths and http(s) URLs pass", () => {
    expect(validateLogoUrl("", "headerLogoUrl")).toBe("")
    expect(validateLogoUrl("/api/media/abc", "headerLogoUrl")).toBe("/api/media/abc")
    expect(validateLogoUrl("https://school.example/logo.png", "footerLogoUrl")).toBe(
      "https://school.example/logo.png"
    )
  })

  test("non-http schemes and bare domains are rejected for every logo field", () => {
    for (const field of ["headerLogoUrl", "footerLogoUrl", "adLogoUrl"]) {
      for (const bad of ["javascript:alert(1)", "data:image/png;base64,AAAA", "cdn.example/logo.png", "ftp://x/y"]) {
        try {
          validateLogoUrl(bad, field)
          expect(true).toBe(false) // must have thrown
        } catch (e) {
          expect((e as { code?: string }).code).toBe("VALIDATION")
        }
      }
    }
  })

  test("defaults ship the new fields: header/footer logos empty, thank-you line set", () => {
    expect(DEFAULT_SITE_CONTENT.headerLogoUrl).toBe("")
    expect(DEFAULT_SITE_CONTENT.footerLogoUrl).toBe("")
    expect(DEFAULT_SITE_CONTENT.thankYouLine.en.length).toBeGreaterThan(3)
    expect(DEFAULT_SITE_CONTENT.thankYouLine.ne.length).toBeGreaterThan(3)
  })
})
