// Catalog page numbers (pure helper, shared by the shop and search pages).

/**
 * Page numbers to show: always the first and last page and the pages around the current one,
 * with gaps ("…") in between, so the bar stays short whatever the number of pages.
 */
export function pageWindow(page: number, pages: number): Array<number | "gap"> {
  const shown = new Set(
    [1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages),
  );
  const sorted = [...shown].sort((a, b) => a - b);
  return sorted.flatMap((n, i) =>
    i > 0 && n - sorted[i - 1]! > 1 ? (["gap", n] as const) : [n],
  );
}
