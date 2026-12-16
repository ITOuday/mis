import { afterEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { products } from "@/features/store/catalog";
import { StoreProvider } from "@/features/store/state";
import { RequirementsField } from "@/features/quotes/RequirementsField";
import {
  currentQuery,
  quoteSuggestions,
  removeTyped,
} from "@/features/quotes/suggest";
import {
  addToQuote,
  parseQuoteList,
  resetQuoteListCache,
  QUOTE_LIST_KEY,
} from "@/features/quotes/quoteList";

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

  it("removes the typed word, and its line when nothing else is on it", () => {
    expect(removeTyped("Hello\ndegr\nThanks", 10)).toEqual({
      value: "Hello\nThanks",
      caret: 6,
    });
    expect(removeTyped("Hello\ndegr", 10)).toEqual({
      value: "Hello",
      caret: 5,
    });
    // What was searched is everything typed on the line, so that is what goes.
    expect(removeTyped("safety helmet", 13)).toEqual({ value: "", caret: 0 });
    expect(removeTyped("d", 1)).toEqual({ value: "d", caret: 1 });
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
    resetQuoteListCache();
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

  it("suggests products while typing, out-of-stock first, and puts the chosen one in the quotation cart", async () => {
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
    expect(area.value).toBe("We need:");
    expect(parseQuoteList(localStorage.getItem(QUOTE_LIST_KEY))).toEqual([
      {
        productId: "degreaser",
        sku: "MIS-0014",
        name: { en: "Industrial degreaser 5 L", ar: "مزيل شحوم صناعي 5 لتر" },
        quantity: 1,
      },
    ]);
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
    expect(area.value).toBe("");
    expect(
      parseQuoteList(localStorage.getItem(QUOTE_LIST_KEY)).map((l) => l.sku),
    ).toEqual(["MIS-0002"]);
  });
});

describe("quotation cart storage", () => {
  afterEach(() => {
    localStorage.clear();
    resetQuoteListCache();
  });
  it("keeps one line per product and ignores damaged storage", () => {
    const helmet = products[0]!;
    addToQuote(helmet);
    addToQuote(helmet);
    expect(parseQuoteList(localStorage.getItem(QUOTE_LIST_KEY))).toHaveLength(
      1,
    );
    expect(parseQuoteList("not json")).toEqual([]);
    expect(
      parseQuoteList(
        JSON.stringify([
          { productId: "a", sku: "A", name: { en: "A", ar: "أ" }, quantity: 0 },
          { productId: "b", sku: "B", name: { en: "B" }, quantity: 1 },
          { productId: "c", sku: "C", name: { en: "C", ar: "ج" }, quantity: 2 },
        ]),
      ).map((l) => l.sku),
    ).toEqual(["C"]);
  });
});
