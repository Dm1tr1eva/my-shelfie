import { describe, it, expect } from "vitest";
import { withDraft } from "./annotation-draft";

describe("withDraft", () => {
  it("fills an empty annotation with the suggestion alone", () => {
    expect(withDraft("", "A city of thieves.")).toBe("A city of thieves.");
    expect(withDraft("  \n ", " A city of thieves. ")).toBe("A city of thieves.");
  });

  it("appends the suggestion as a new paragraph and keeps the user's text as it is", () => {
    expect(withDraft("  My own words, my way.", "A city of thieves.")).toBe(
      "  My own words, my way.\n\nA city of thieves.",
    );
  });

  it("does not stack blank lines after text that already ends with them", () => {
    expect(withDraft("My own words.\n\n\n", "A city of thieves.")).toBe(
      "My own words.\n\nA city of thieves.",
    );
  });
});
