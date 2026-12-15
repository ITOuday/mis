import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { T } from "@/features/store/translations";

// The category seed migration must stay identical to the storefront's category source.
const migrationsDir = join(process.cwd(), "supabase", "migrations");
const seedFile = readdirSync(migrationsDir).find((f) =>
  f.endsWith("_catalog_categories_seed.sql"),
);

const str = "'((?:[^']|'')*)'";
const rowPattern = new RegExp(
  `^\\s*\\(${str},'(department|subcategory)',(null|${str}),(null|'department'),${str},${str},` +
    `null,null,(\\d+),'([0-9.]+)',true,(null|true),true\\)[,;]?$`,
);

type SeedRow = {
  slug: string;
  kind: "department" | "subcategory";
  parentSlug: string | null;
  nameEn: string;
  nameAr: string;
  sortOrder: number;
  legacyIndex: string;
};

function parseRows(sql: string): SeedRow[] {
  const unquote = (s: string) => s.replace(/''/g, "'");
  return sql.split("\n").flatMap((line) => {
    const m = rowPattern.exec(line);
    if (!m) return [];
    return [
      {
        slug: unquote(m[1]!),
        kind: m[2] as SeedRow["kind"],
        parentSlug: m[4] === undefined ? null : unquote(m[4]),
        nameEn: unquote(m[6]!),
        nameAr: unquote(m[7]!),
        sortOrder: Number(m[8]),
        legacyIndex: m[9]!,
      },
    ];
  });
}

describe("category seed migration", () => {
  const rows = seedFile
    ? parseRows(readFileSync(join(migrationsDir, seedFile), "utf8"))
    : [];
  const departments = rows.filter((r) => r.kind === "department");

  it("exists and contains exactly 40 rows", () => {
    expect(seedFile).toBeDefined();
    expect(rows).toHaveLength(40);
  });

  it("matches the 8 departments in translations.ts, in order", () => {
    expect(departments.map((d) => d.nameEn)).toEqual([...T.en.catList]);
    expect(departments.map((d) => d.nameAr)).toEqual([...T.ar.catList]);
    expect(departments.map((d) => d.sortOrder)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(departments.map((d) => d.legacyIndex)).toEqual(
      T.en.catList.map((_, i) => String(i)),
    );
  });

  it("matches the 32 subcategories in translations.ts, under the right department", () => {
    departments.forEach((dept, d) => {
      const subs = rows.filter((r) => r.parentSlug === dept.slug);
      expect(subs.map((s) => s.nameEn)).toEqual([...T.en.subcategories[d]!]);
      expect(subs.map((s) => s.nameAr)).toEqual([...T.ar.subcategories[d]!]);
      expect(subs.map((s) => s.sortOrder)).toEqual([0, 1, 2, 3]);
      expect(subs.map((s) => s.legacyIndex)).toEqual(
        [0, 1, 2, 3].map((i) => `${d}.${i}`),
      );
    });
  });

  it("uses globally unique, URL-safe slugs", () => {
    const slugs = rows.map((r) => r.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const s of slugs) expect(s).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("stores names in Unicode NFC, as the database requires", () => {
    for (const r of rows) {
      expect(r.nameEn).toBe(r.nameEn.normalize("NFC"));
      expect(r.nameAr).toBe(r.nameAr.normalize("NFC"));
    }
  });
});
