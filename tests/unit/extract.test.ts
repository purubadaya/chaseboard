import { describe, it, expect } from "vitest";
import { MockExtractor, validate, extraction } from "../../src/lib/extract";
describe("document review", () => {
  it("flags invalid identifiers, totals and low-confidence fields", async () => {
    const r = await new MockExtractor().extract(Buffer.alloc(0), "image/png");
    if (!("fields" in r)) throw Error("Expected invoice");
    expect(validate(r)).toEqual([]);
    r.fields.taxable.confidence = 0.2;
    r.fields.total.value = 0;
    r.fields.gstin.value = "invalid";
    expect(validate(r)).toEqual([
      "taxable",
      "GSTIN checksum",
      "Invoice arithmetic",
    ]);
  });
  it("validates statements and unknown classifications", async () => {
    const provider = new MockExtractor();
    expect(
      extraction.parse(
        await provider.extract(
          Buffer.alloc(0),
          "application/pdf",
          "BANK_STATEMENT",
        ),
      ).type,
    ).toBe("BANK_STATEMENT");
    expect(validate({ type: "UNKNOWN", confidence: 0.1 })).toContain(
      "Classification needs review",
    );
    expect(extraction.safeParse({ type: "INVOICE", fields: {} }).success).toBe(
      false,
    );
  });
});
