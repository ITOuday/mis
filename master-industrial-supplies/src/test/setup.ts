import "@testing-library/jest-dom/vitest";

import { afterEach } from "vitest";

// Browser shims only apply to jsdom suites; node-environment suites (Edge Function logic) skip them.
if (typeof window !== "undefined") {
  // The language cookie would otherwise carry one test's language into the next.
  afterEach(() => {
    document.cookie = "mis-lang=; Path=/; Max-Age=0";
  });

  Object.defineProperty(window, "scrollTo", {
    writable: true,
    value: () => {},
  });

  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => {},
    }),
  });
}
