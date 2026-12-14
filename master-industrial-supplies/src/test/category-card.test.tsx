import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Wrench } from "lucide-react";
import { CategoryCard } from "@/components/CategoryCard";

describe("CategoryCard", () => {
  it("renders a native disclosure with its subcategories", () => {
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(
      <CategoryCard
        id="tooling"
        name="Tooling"
        icon={Wrench}
        subcategories={["Hand tools", "Power tools"]}
      />,
    );
    const details = container.querySelector("details")!;
    expect(details.id).toBe("tooling");
    expect(details.open).toBe(false);
    expect(details.querySelector("summary")?.textContent).toBe("Tooling");
    expect(details.querySelectorAll("li")).toHaveLength(2);
    expect(details.textContent).toContain("Power tools");
  });

  it("supports Arabic labels", () => {
    const html = renderToStaticMarkup(
      <CategoryCard
        id="tooling"
        name="العدد والأدوات"
        icon={Wrench}
        subcategories={["العدد اليدوية"]}
      />,
    );
    expect(html).toContain("العدد اليدوية");
  });
});
