import { describe, it, expect } from "vitest";
import { safeReturnPath, withNext } from "./return-to";

const ORIGIN = "https://my-shelfie.example";

describe("the page to return to after signing in", () => {
  it.each([
    ["/books/b1", "/books/b1"],
    ["/library?q=ash&genre=Fantasy", "/library?q=ash&genre=Fantasy"],
    ["/series/s1", "/series/s1"],
    ["/%2F%2Fevil.com", "/%2F%2Fevil.com"],
  ])("keeps the page of this site %s", (raw, expected) => {
    expect(safeReturnPath(raw, ORIGIN)).toBe(expected);
  });

  it.each([
    ["nothing", null],
    ["an empty value", ""],
    ["another site without a scheme", "//evil.com"],
    ["another site with a scheme", "https://evil.com/books/b1"],
    ["a script", "javascript:alert(1)"],
    ["a backslash the browser reads as a slash", "/\\evil.com"],
    ["a tab the browser strips", "/\t/evil.com"],
    ["a newline the browser strips", "/\n/evil.com"],
    ["a relative path", "books/b1"],
    ["the sign-in page", "/login"],
    ["the sign-in page with a trailing slash and capitals", "/Login/"],
    ["the sign-up page", "/register?next=/books/b1"],
    ["the API", "/api/auth/me"],
  ])("opens Home instead of %s", (_name, raw) => {
    expect(safeReturnPath(raw, ORIGIN)).toBe("/dashboard");
  });

  it("drops a hash fragment", () => {
    expect(safeReturnPath("/books/b1#notes", ORIGIN)).toBe("/books/b1");
  });

  it("carries the page in one encoded parameter, or none", () => {
    expect(withNext("/login", "/library?q=a&genre=b")).toBe(
      "/login?next=%2Flibrary%3Fq%3Da%26genre%3Db",
    );
    expect(withNext("/register", null)).toBe("/register");
  });
});
