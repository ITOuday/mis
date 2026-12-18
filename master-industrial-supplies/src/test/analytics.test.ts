import { describe, expect, it } from "vitest";
import { analyticsBeforeSend } from "@/lib/analytics";

describe("analyticsBeforeSend", () => {
  it("keeps normal pages and their filters", () => {
    expect(
      analyticsBeforeSend({
        url: "https://masteris.ly/search?q=gloves&page=2",
      }),
    ).toEqual({ url: "https://masteris.ly/search?q=gloves&page=2" });
  });

  it("removes private tokens from survey and unsubscribe links", () => {
    const token = "ab".repeat(32);
    expect(
      analyticsBeforeSend({ url: `https://masteris.ly/survey?token=${token}` }),
    ).toEqual({ url: "https://masteris.ly/survey" });
    expect(
      analyticsBeforeSend({
        url: `https://masteris.ly/unsubscribe?token=${token}&x=1`,
      }),
    ).toEqual({ url: "https://masteris.ly/unsubscribe?x=1" });
  });

  it("does not count staff pages or malformed addresses", () => {
    expect(
      analyticsBeforeSend({ url: "https://masteris.ly/admin" }),
    ).toBeNull();
    expect(
      analyticsBeforeSend({ url: "https://masteris.ly/admin/x?y=1" }),
    ).toBeNull();
    expect(analyticsBeforeSend({ url: "not a url" })).toBeNull();
    expect(
      analyticsBeforeSend({ url: "https://masteris.ly/administration" }),
    ).not.toBeNull();
  });
});
