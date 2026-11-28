import { it, expect } from "vitest";
import { readFile } from "node:fs/promises";
import {
  csv,
  csvRows,
  records,
  mapRows,
  portalJSON,
} from "../../src/lib/sheets";
import { reconcile, summary } from "../../src/lib/tax";
it("ingests the shipped portal JSON and purchase register", async () => {
  const a = mapRows(
      records(
        csvRows(await readFile("public/samples/purchase-register.csv", "utf8")),
      ),
    ),
    b = portalJSON(await readFile("public/samples/gstr-2b.json", "utf8"));
  const rows = reconcile(a, b);
  expect(rows.map((r) => r.category).sort()).toEqual([
    "AMOUNT_MISMATCH",
    "MATCHED",
    "MISSING_IN_2B",
    "MISSING_IN_BOOKS",
  ]);
  expect(summary(rows).books).toBe(607.5);
  expect(summary(rows).portal).toBe(720);
  expect(summary(rows).eligible).toBe(180);
});
it("handles quoted delimiters, double quotes and embedded line breaks", () => {
  expect(csvRows('a,b\r\n"x,y","a""b\nc"')).toEqual([
    ["a", "b"],
    ["x,y", 'a"b\nc'],
  ]);
  expect(() => csvRows('"unfinished')).toThrow();
  expect(() => records([["name", "name"]])).toThrow();
});
it("neutralises spreadsheet formulas and preserves numeric negatives", () => {
  expect(csv([["=1+1", -2]])).toContain('"\'=1+1","-2"');
});
