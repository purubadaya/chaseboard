export const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export function checkDigit(base: string) {
  let sum = 0;
  for (let i = 0; i < base.length; i++) {
    const n = alphabet.indexOf(base[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(n / 36) + (n % 36);
  }
  return alphabet[(36 - (sum % 36)) % 36];
}
export function validGSTIN(s: string) {
  return (
    /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(s) &&
    checkDigit(s.slice(0, 14)) === s[14]
  );
}
export function normalized(s: string) {
  return s
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .replace(/^0+(?=.)/, "")
    .replace(/([A-Z])0+(?=\d)/g, "$1");
}
export const paise = (n: number) => Math.round((n + Number.EPSILON) * 100);
export type Invoice = {
  gstin: string;
  number: string;
  date: string;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  supplier: string;
};
export const heads = (i: Invoice) =>
  [i.taxable, i.cgst, i.sgst, i.igst].map(paise);
export const itc = (i: Invoice) =>
  heads(i)
    .slice(1)
    .reduce((a, b) => a + b, 0);
export const total = (i: Invoice) => heads(i).reduce((a, b) => a + b, 0);
export type Category =
  | "MATCHED"
  | "AMOUNT_MISMATCH"
  | "TAX_HEAD_MISMATCH"
  | "MISSING_IN_BOOKS"
  | "MISSING_IN_2B"
  | "POSSIBLE_DUPLICATE"
  | "DATE_MISMATCH";
export type Result = {
  category: Category;
  books: Invoice[];
  portal: Invoice[];
  method: string;
};
const key = (i: Invoice) => i.gstin + "|" + normalized(i.number);
function index(rows: Invoice[], fn: (i: Invoice) => string) {
  const out = new Map<string, Invoice[]>();
  for (const i of rows) {
    const k = fn(i);
    const a = out.get(k);
    if (a) a.push(i);
    else out.set(k, [i]);
  }
  return out;
}
function classify(a: Invoice, b: Invoice): Category {
  if (
    Math.abs(total(a) - total(b)) > 100 ||
    Math.abs(paise(a.taxable) - paise(b.taxable)) > 100 ||
    Math.abs(itc(a) - itc(b)) > 100
  )
    return "AMOUNT_MISMATCH";
  if (
    heads(a)
      .slice(1)
      .some((n, k) => Math.abs(n - heads(b)[k + 1]) > 100)
  )
    return "TAX_HEAD_MISMATCH";
  return a.date.slice(0, 7) !== b.date.slice(0, 7)
    ? "DATE_MISMATCH"
    : "MATCHED";
}
function variants(s: string) {
  return new Set([
    s,
    ...Array.from(s, (_, i) => s.slice(0, i) + s.slice(i + 1)),
  ]);
}
function near(a: string, b: string) {
  if (a.length === b.length)
    return [...a].filter((c, i) => c !== b[i]).length <= 1;
  return (
    Math.abs(a.length - b.length) === 1 &&
    (a.length > b.length ? variants(a).has(b) : variants(b).has(a))
  );
}
export function reconcile(books: Invoice[], portal: Invoice[]): Result[] {
  const left = new Set(books),
    right = new Set(portal),
    out: Result[] = [];
  function emit(
    category: Category,
    a: Invoice[],
    b: Invoice[],
    method: string,
  ) {
    a.forEach((i) => left.delete(i));
    b.forEach((i) => right.delete(i));
    out.push({ category, books: a, portal: b, method });
  }
  const ai = index(books, key),
    bi = index(portal, key);
  for (const k of new Set([...ai.keys(), ...bi.keys()])) {
    const a = ai.get(k) ?? [],
      b = bi.get(k) ?? [];
    if (a.length > 1 || b.length > 1)
      emit("POSSIBLE_DUPLICATE", a, b, "repeated key");
    else if (a[0] && b[0]) emit(classify(a[0], b[0]), a, b, "exact");
  }
  const fuzzy = new Map<string, Invoice[]>();
  for (const b of right) {
    for (const v of variants(normalized(b.number))) {
      const k = b.gstin + "|" + v;
      const items = fuzzy.get(k) ?? [];
      items.push(b);
      fuzzy.set(k, items);
    }
  }
  const candidates = new Map<Invoice, Invoice>(),
    counts = new Map<Invoice, number>();
  for (const a of left) {
    const hits = new Set<Invoice>();
    for (const v of variants(normalized(a.number)))
      for (const b of fuzzy.get(a.gstin + "|" + v) ?? []) {
        if (
          Math.abs(total(a) - total(b)) <= 100 &&
          Math.abs(Date.parse(a.date) - Date.parse(b.date)) <= 30 * 86400000 &&
          near(normalized(a.number), normalized(b.number))
        )
          hits.add(b);
      }
    for (const b of hits) counts.set(b, (counts.get(b) ?? 0) + 1);
    if (hits.size === 1) candidates.set(a, [...hits][0]);
  }
  for (const [a, b] of candidates)
    if (counts.get(b) === 1) emit(classify(a, b), [a], [b], "fuzzy");
  const group = (i: Invoice) => i.gstin + "|" + i.date;
  const ga = index([...left], group),
    gb = index([...right], group);
  for (const [k, a] of ga) {
    const b = gb.get(k);
    if (
      !b ||
      Math.min(a.length, b.length) !== 1 ||
      Math.max(a.length, b.length) < 2
    )
      continue;
    const sum = (arr: Invoice[], h: number) =>
      arr.reduce((n, i) => n + heads(i)[h], 0);
    if ([0, 1, 2, 3].every((h) => Math.abs(sum(a, h) - sum(b, h)) <= 100))
      emit("MATCHED", a, b, "suspected split/merge");
  }
  for (const a of left) emit("MISSING_IN_2B", [a], [], "unpaired");
  for (const b of right) emit("MISSING_IN_BOOKS", [], [b], "unpaired");
  return out;
}
export function summary(rows: Result[]) {
  const categories: Record<string, { count: number; value: number }> = {},
    suppliers: Record<string, number> = Object.create(null);
  let books = 0,
    portal = 0,
    eligible = 0;
  for (const r of rows) {
    const a = r.books.reduce((n, i) => n + itc(i), 0),
      b = r.portal.reduce((n, i) => n + itc(i), 0);
    books += a;
    portal += b;
    const c = (categories[r.category] ??= { count: 0, value: 0 });
    c.count++;
    c.value += Math.max(a, b) / 100;
    if (r.category === "MATCHED") eligible += Math.min(a, b);
    else {
      const k = (r.books[0] ?? r.portal[0]).gstin;
      let discrepancy = Math.max(Math.abs(a), Math.abs(b));
      if (r.category === "AMOUNT_MISMATCH") discrepancy = Math.abs(a - b);
      if (r.category === "TAX_HEAD_MISMATCH") {
        const x = heads(r.books[0]),
          y = heads(r.portal[0]);
        discrepancy = Math.max(...[1, 2, 3].map((h) => Math.abs(x[h] - y[h])));
      }
      suppliers[k] = (suppliers[k] ?? 0) + discrepancy / 100;
    }
  }
  return {
    books: books / 100,
    portal: portal / 100,
    eligible: eligible / 100,
    atRisk: (books - eligible) / 100,
    categories,
    topSuppliers: Object.entries(suppliers)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10),
  };
}
export function draft(r: Result, lang: string) {
  const i = r.books[0] ?? r.portal[0];
  if (r.category === "MATCHED") return null;
  if (r.category === "MISSING_IN_2B")
    return lang === "hi"
      ? `कृपया आपूर्तिकर्ता ${i.supplier} को भेजें: चालान ${i.number} अपने GSTR-1 में दर्ज या सुधारें।`
      : `Please forward to ${i.supplier}: Please file or correct invoice ${i.number} in your GSTR-1.`;
  return lang === "hi"
    ? `कृपया ${i.supplier} का चालान ${i.number} जाँच के लिए साझा करें।`
    : `Please share invoice ${i.number} from ${i.supplier} so we can verify the discrepancy.`;
}
