import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Wrench } from "lucide-react";
import { CategoryCard } from "@/components/CategoryCard";

describe("CategoryCard", () => {
  it("renders a native disclosure with a category link", () => {
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(
      <CategoryCard
        id="tooling"
        name="Tooling"
        icon={Wrench}
        actionLabel="View category"
      />,
    );
    const details = container.querySelector("details")!;
    expect(details.id).toBe("tooling");
    expect(details.open).toBe(false);
    expect(details.querySelector("summary")?.textContent).toBe("Tooling");
    expect(details.textContent).toContain("View category");
    expect(details.querySelector("a")?.getAttribute("href")).toBe(
      "/shop?category=tooling",
    );
  });

  it("supports Arabic labels", () => {
    const html = renderToStaticMarkup(
      <CategoryCard
        id="tooling"
        name="العدد والأدوات"
        icon={Wrench}
        actionLabel="عرض المنتجات"
      />,
    );
    expect(html).toContain("العدد والأدوات");
    expect(html).toContain("عرض المنتجات");
  });
});
