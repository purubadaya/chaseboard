import { describe, it, expect } from "vitest";
import {
  reconcile,
  normalized,
  summary,
  validGSTIN,
  type Invoice,
} from "../../src/lib/tax";
import { intent, nextAllowed, inWindow, DAY } from "../../src/lib/chase";
const base: Invoice = {
  gstin: "27AAPFU0939F1ZV",
  number: " INV-00012 ",
  date: "2026-10-31",
  supplier: "Demo",
  taxable: 100,
  cgst: 9,
  sgst: 9,
  igst: 0,
};
describe("matching", () => {
  for (const [name, a, b, category] of [
    ["punctuation", [base], [{ ...base, number: "inv/12" }], "MATCHED"],
    ["amount", [base], [{ ...base, taxable: 102 }], "AMOUNT_MISMATCH"],
    [
      "tax transfer",
      [base],
      [{ ...base, cgst: 0, sgst: 0, igst: 18 }],
      "TAX_HEAD_MISMATCH",
    ],
    ["next period", [base], [{ ...base, date: "2026-11-01" }], "DATE_MISMATCH"],
    ["absent portal", [base], [], "MISSING_IN_2B"],
    ["absent books", [], [base], "MISSING_IN_BOOKS"],
    ["repeat", [base, { ...base }], [base], "POSSIBLE_DUPLICATE"],
    ["fuzzy", [base], [{ ...base, number: "INV13" }], "MATCHED"],
    [
      "split",
      [base],
      [1, 2].map((n) => ({
        ...base,
        number: "X" + n,
        taxable: 50,
        cgst: 4.5,
        sgst: 4.5,
      })),
      "MATCHED",
    ],
  ] as [string, Invoice[], Invoice[], string][])
    it(name, () =>
      expect(reconcile(a, b).map((r) => r.category)).toEqual([category]),
    );
  it("20k invoices per side", () => {
    const a = Array.from({ length: 20000 }, (_, i) => ({
      ...base,
      number: "B" + i,
    }));
    const t = performance.now();
    expect(summary(reconcile(a, a)).eligible).toBe(360000);
    expect(performance.now() - t).toBeLessThan(60000);
  }, 60000);
  it("checks identifiers", () => {
    expect(validGSTIN(base.gstin)).toBe(true);
    expect(validGSTIN(base.gstin.slice(0, -1) + "A")).toBe(false);
    expect(normalized("0002/6")).toBe("26");
  });
});
it("observes IST quiet boundaries and promises", () => {
  const t = Date.parse("2026-10-31T15:30:00Z");
  expect(nextAllowed(t)).toBe(t + DAY / 2);
  expect(intent("कल भेज दूंगा")).toBe("PROMISE");
  expect(intent("STOP!")).toBe("STOP");
  expect(inWindow(new Date(t), t + DAY)).toBe(false);
});
it("does not pair fuzzy invoices outside their date or amount tolerance", () => {
  for (const b of [
    { ...base, number: "INV13", taxable: 101.01 },
    { ...base, number: "INV13", date: "2026-12-01" },
  ]) {
    expect(reconcile([base], [b]).map((r) => r.category)).toEqual([
      "MISSING_IN_2B",
      "MISSING_IN_BOOKS",
    ]);
  }
});
it("preserves two equally plausible fuzzy candidates for human review", () => {
  const out = reconcile(
    [base],
    [
      { ...base, number: "INV13" },
      { ...base, number: "INV14" },
    ],
  );
  expect(out.some((r) => r.category === "MATCHED")).toBe(false);
});
it("isolates supplier identities even when normalized invoice numbers agree", () => {
  const out = reconcile([base], [{ ...base, gstin: "08DIFFERENTGST0" }]);
  expect(out.map((r) => r.category)).toEqual([
    "MISSING_IN_2B",
    "MISSING_IN_BOOKS",
  ]);
});
