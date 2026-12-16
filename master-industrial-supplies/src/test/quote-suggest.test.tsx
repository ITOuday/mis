import { afterEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { products } from "@/features/store/catalog";
import { StoreProvider } from "@/features/store/state";
import { RequirementsField } from "@/features/quotes/RequirementsField";
import {
  currentQuery,
  insertSuggestion,
  quoteSuggestions,
} from "@/features/quotes/suggest";

// Uses the demo catalog: the ProCare degreaser is the out-of-stock item.

describe("quote suggestion helpers", () => {
  it("searches what is typed on the caret's line, from 2 characters", () => {
    expect(currentQuery("d", 1)).toBeNull();
    expect(currentQuery("de", 2)).toEqual({ start: 0, end: 2, query: "de" });
    const text = "first line\ngrease 1 kg\nlast";
    const caret = text.indexOf("1 kg");
    expect(currentQuery(text, caret)).toEqual({
      start: 11,
      end: 22,
      query: "grease",
    });
    // A line already filled from a suggestion is not searched again.
    expect(currentQuery("MIS-0001 — Safety helmet × 1", 28)).toBeNull();
  });

  it("puts out-of-stock products first", () => {
    const names = quoteSuggestions(products, "procare").map((p) => p.id);
    expect(names).toEqual(["degreaser", "grease"]);
    expect(quoteSuggestions(products, "industrial", 2)).toHaveLength(2);
  });

  it("replaces the typed line and moves to a new line", () => {
    const value = "Hello\ndegr\nThanks";
    const result = insertSuggestion(value, 10, "MIS-0014 — Degreaser × 1");
    expect(result.value).toBe("Hello\nMIS-0014 — Degreaser × 1\nThanks");
    expect(result.caret).toBe("Hello\nMIS-0014 — Degreaser × 1\n".length);
    expect(insertSuggestion("degr", 4, "X × 1").value).toBe("X × 1\n");
  });
});

describe("requirements field", () => {
  let root: Root | undefined;
  let container: HTMLDivElement;
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  afterEach(async () => {
    await act(async () => root?.unmount());
    container?.remove();
    localStorage.clear();
  });
  async function settle() {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
  }
  async function render() {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => {
      root!.render(
        <QueryClientProvider client={new QueryClient()}>
          <StoreProvider>
            <RequirementsField />
          </StoreProvider>
        </QueryClientProvider>,
      );
    });
    return container.querySelector("textarea")!;
  }
  async function type(area: HTMLTextAreaElement, value: string) {
    await act(async () => {
      area.focus();
      Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value",
      )!.set!.call(area, value);
      area.setSelectionRange(value.length, value.length);
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await settle();
  }
  const key = (area: HTMLTextAreaElement, name: string) =>
    act(async () => {
      area.dispatchEvent(
        new KeyboardEvent("keydown", { key: name, bubbles: true }),
      );
    });

  it("suggests products while typing, out-of-stock first, and inserts the chosen one", async () => {
    const area = await render();
    expect(area.getAttribute("aria-expanded")).toBe("false");
    await type(area, "We need:\nprocare");
    expect(area.getAttribute("aria-expanded")).toBe("true");
    const options = [...container.querySelectorAll('[role="option"]')];
    expect(options[0]?.textContent).toContain("Industrial degreaser 5 L");
    expect(options[0]?.textContent).toContain("On request");
    expect(options[1]?.textContent).toContain("In stock");
    await key(area, "ArrowDown");
    expect(area.getAttribute("aria-activedescendant")).toBe(options[0]!.id);
    await key(area, "Enter");
    await settle();
    expect(area.value).toBe(
      "We need:\nMIS-0014 — Industrial degreaser 5 L × 1\n",
    );
    expect(area.getAttribute("aria-expanded")).toBe("false");
  });

  it("closes with Escape and keeps what was typed", async () => {
    const area = await render();
    await type(area, "helmet");
    expect(area.getAttribute("aria-expanded")).toBe("true");
    await key(area, "Escape");
    expect(area.getAttribute("aria-expanded")).toBe("false");
    expect(area.value).toBe("helmet");
  });

  it("chooses with the mouse too", async () => {
    const area = await render();
    await type(area, "drill");
    await act(async () => {
      (container.querySelector('[role="option"]') as HTMLElement).click();
    });
    await settle();
    expect(area.value).toBe("MIS-0002 — Cordless drill 18V × 1\n");
  });
});
