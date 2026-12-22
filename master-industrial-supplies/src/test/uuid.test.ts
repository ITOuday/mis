import { afterEach, describe, expect, it, vi } from "vitest";
import { newUuid } from "@/lib/uuid";

const v4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("newUuid", () => {
  afterEach(() => vi.restoreAllMocks());

  it("uses crypto.randomUUID when the browser has it", () => {
    expect(newUuid()).toMatch(v4);
  });

  it("still works on browsers without crypto.randomUUID", () => {
    vi.spyOn(globalThis, "crypto", "get").mockReturnValue({
      getRandomValues: (a: Uint8Array) => {
        for (let i = 0; i < a.length; i++) a[i] = (i * 37 + 11) & 0xff;
        return a;
      },
    } as unknown as Crypto);
    const id = newUuid();
    expect(id).toMatch(v4);
    expect(newUuid()).toBe(id);
  });
});
