import assert from "node:assert/strict";
import { reconcile, summary, validGSTIN } from "../src/lib/tax.ts";
import { intent, nextAllowed } from "../src/lib/chase.ts";
const item = {
  gstin: "27AAPFU0939F1ZV",
  number: "INV/0001",
  supplier: "Test",
  date: "2026-10-01",
  taxable: 100,
  cgst: 9,
  sgst: 9,
  igst: 0,
};
assert(validGSTIN(item.gstin));
assert.equal(intent("रोकें"), "STOP");
assert.equal(
  new Date(nextAllowed(Date.parse("2026-10-01T15:30Z"))).toISOString(),
  "2026-10-02T03:30:00.000Z",
);
for (const [patch, result] of [
  [{ number: "inv-1" }, "MATCHED"],
  [{ taxable: 200 }, "AMOUNT_MISMATCH"],
  [{ igst: 18, cgst: 0, sgst: 0 }, "TAX_HEAD_MISMATCH"],
  [{ date: "2026-11-01" }, "DATE_MISMATCH"],
])
  assert.equal(reconcile([item], [{ ...item, ...patch }])[0].category, result);
const a = Array.from({ length: 20000 }, (_, i) => ({
  ...item,
  number: "A" + i,
}));
const start = performance.now();
assert.equal(summary(reconcile(a, a)).eligible, 360000);
console.log(
  "Passed domain smoke and 20,000 paired rows in",
  Math.round(performance.now() - start),
  "ms",
);
