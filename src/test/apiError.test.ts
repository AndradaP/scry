import { describe, it, expect } from "vitest";
import { readApiError, hasContent, GENERIC_ERROR } from "@/lib/apiError";

describe("readApiError", () => {
  it("shows the reader-facing message on a rate limit", () => {
    // The shape that used to render as a blank teardown instead of this text.
    expect(
      readApiError(429, {
        error: "daily_limit_exceeded",
        message: "You've used all 5 of your teardowns today. Your limit resets at midnight CST.",
      }),
    ).toBe("You've used all 5 of your teardowns today. Your limit resets at midnight CST.");

    expect(
      readApiError(429, {
        error: "chat_limit_exceeded",
        message: "You've reached the 10 message limit for this teardown.",
      }),
    ).toBe("You've reached the 10 message limit for this teardown.");
  });

  it("shows validation text on a 400", () => {
    expect(readApiError(400, { error: "Your teardown is too short to critique." }))
      .toBe("Your teardown is too short to critique.");
  });

  it("hides internal detail on a 500", () => {
    // The Listen Labs failure: a retired model ID must not reach the UI.
    expect(
      readApiError(500, {
        error: "model: claude-sonnet-4-5 was not found. It was retired on 2026-11-30.",
      }),
    ).toBe(GENERIC_ERROR);
    expect(readApiError(500, { error: "No content in Claude response" })).toBe(GENERIC_ERROR);
  });

  it("falls back when the body is unusable", () => {
    expect(readApiError(502, null)).toBe(GENERIC_ERROR);
    expect(readApiError(500, {})).toBe(GENERIC_ERROR);
    expect(readApiError(400, { error: "   " })).toBe(GENERIC_ERROR);
  });
});

describe("hasContent", () => {
  it("rejects the all-empty result that rendered as a titled blank page", () => {
    const sections = [
      { key: "product_overview", content: "" },
      { key: "key_insights", content: "" },
      { key: "lennys_lens", content: "   " },
    ];
    expect(hasContent(sections)).toBe(false);
  });

  it("accepts a result with any real section", () => {
    expect(hasContent([{ content: "" }, { content: "Listen Labs sells..." }])).toBe(true);
  });
});
