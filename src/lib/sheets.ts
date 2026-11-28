async function excel() {
  return (await import("exceljs")).default;
}
import { z } from "zod";
import { validGSTIN, type Invoice, type Result, summary } from "./tax";
export const invoice = z.object({
  gstin: z.string().trim().toUpperCase().refine(validGSTIN),
  number: z.string().trim().min(1).max(64),
  supplier: z.string().max(200),
  date: z
    .string()
    .regex(/^\d{4}-\d\d-\d\d$/)
    .refine(
      (s) => !isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s),
    ),
  taxable: z.coerce.number().finite(),
  cgst: z.coerce.number().finite(),
  sgst: z.coerce.number().finite(),
  igst: z.coerce.number().finite(),
});
export function csvRows(s: string) {
  let field = "",
    row: string[] = [],
    quoted = false;
  const rows: string[][] = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') {
      if (quoted && s[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (c === "," || c === "\n")) {
      row.push(field.replace(/\r$/, ""));
      field = "";
      if (c === "\n") {
        rows.push(row);
        row = [];
      }
    } else field += c;
  }
  if (quoted) throw Error("Unclosed quote");
  if (field || row.length) {
    row.push(field.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows;
}
export function records(rows: string[][]) {
  const [header, ...body] = rows;
  if (!header?.length) throw Error("Empty input");
  const names = header.map((h) => h.trim().replace(/^\uFEFF/, ""));
  if (new Set(names).size !== names.length)
    throw Error("Duplicate column names");
  return body
    .filter((r) => r.some(Boolean))
    .map((r) => Object.fromEntries(names.map((k, i) => [k, r[i] ?? ""])));
}
export async function tabular(buf: Buffer, file: string) {
  if (buf.length > 16 * 1024 * 1024) throw Error("Maximum input is 16 MiB");
  if (!file.toLowerCase().endsWith(".xlsx"))
    return records(csvRows(buf.toString("utf8")));
  checkArchive(buf);
  const Excel = await excel();
  const wb = new Excel.Workbook();
  await wb.xlsx.load(buf as unknown as Parameters<typeof wb.xlsx.load>[0]);
  const sheet =
    wb.worksheets.find((s) => /b2b/i.test(s.name)) ?? wb.worksheets[0];
  if (!sheet || sheet.rowCount > 100005 || sheet.columnCount > 250)
    throw Error("Unsupported worksheet size");
  const rows: string[][] = [];
  sheet.eachRow((row) => {
    const cells: string[] = [];
    row.eachCell({ includeEmpty: true }, (c, i) => {
      cells[i - 1] =
        c.value instanceof Date ? c.value.toISOString().slice(0, 10) : c.text;
    });
    rows.push(cells);
  });
  const h = rows.findIndex((r) => r.some((c) => /GSTIN of supplier/i.test(c)));
  if (h < 0) return records(rows);
  const header = [...rows[h]];
  let start = h + 1;
  while (
    start < rows.length &&
    !rows[start].some(
      (c) => typeof c === "string" && validGSTIN(c.trim().toUpperCase()),
    )
  ) {
    rows[start].forEach((v, i) => {
      if (
        v &&
        /invoice number|invoice date|taxable value|integrated tax|central tax|state\/ut tax/i.test(
          v,
        )
      )
        header[i] = v;
    });
    start++;
  }
  const keys = header.map((v, i) =>
    !v || header.indexOf(v) !== i ? "extra_" + i : v,
  );
  return records([
    keys,
    ...rows
      .slice(start)
      .filter((r) => r.some(Boolean) && !/^total$/i.test(r[0]?.trim() ?? "")),
  ]);
}
export const columns = Object.keys(invoice.shape);
export const portalColumns: Record<string, string> = {
  gstin: "GSTIN of supplier",
  supplier: "Trade/Legal name",
  number: "Invoice number",
  date: "Invoice Date",
  taxable: "Taxable Value",
  cgst: "Central Tax",
  sgst: "State/UT Tax",
  igst: "Integrated Tax",
};
function iso(s: string) {
  const m = /^(\d\d)[/-](\d\d)[/-](\d{4})$/.exec(s);
  return m ? [m[3], m[2], m[1]].join("-") : s;
}
export function mapRows(
  rows: Record<string, string>[],
  mapping: Record<string, string> = {},
) {
  return rows.map((r, i) => {
    const v = Object.fromEntries(
      columns.map((k) => {
        const name = mapping[k] ?? k;
        const match = Object.keys(r).find(
          (h) =>
            h.toLowerCase() === name.toLowerCase() ||
            (!mapping[k] &&
              h.toLowerCase().startsWith(portalColumns[k].toLowerCase())),
        );
        if (!match && k !== "supplier") throw Error("Missing column " + name);
        return [k, match ? r[match] : ""];
      }),
    );
    v.date = iso(v.date);
    for (const k of ["taxable", "cgst", "sgst", "igst"])
      v[k] = v[k].replace(/,/g, "");
    const result = invoice.safeParse(v);
    if (!result.success)
      throw Error(
        "Invoice row " +
          (i + 2) +
          ": " +
          result.error.issues.map((e) => e.path.join(".")).join(", "),
      );
    return result.data;
  });
}
const portalInvoice = z.object({
  inum: z.string(),
  dt: z.string(),
  txval: z.number().optional(),
  igst: z.number().optional(),
  cgst: z.number().optional(),
  sgst: z.number().optional(),
  items: z
    .array(
      z.object({
        txval: z.number(),
        igst: z.number().optional(),
        cgst: z.number().optional(),
        sgst: z.number().optional(),
      }),
    )
    .optional(),
});
export function portalJSON(text: string): Invoice[] {
  const root = JSON.parse(text);
  if (Array.isArray(root)) return invoice.array().parse(root);
  const docdata = (root.data ?? root).docdata;
  if (
    docdata &&
    Object.entries(docdata).some(
      ([k, v]) => k !== "b2b" && Array.isArray(v) && v.length > 0,
    )
  )
    throw Error(
      "This file includes additional portal sections. Export B2B invoices separately.",
    );
  const suppliers = z
    .array(
      z.object({
        ctin: z.string(),
        trdnm: z.string().optional(),
        inv: z.array(portalInvoice),
      }),
    )
    .parse((root.data ?? root).docdata?.b2b);
  return suppliers.flatMap((s) =>
    s.inv.map((i) => {
      const parts = i.items ?? [i];
      const sum = (k: "txval" | "igst" | "cgst" | "sgst") =>
        parts.reduce((n, x) => n + (x[k] ?? 0), 0);
      return invoice.parse({
        gstin: s.ctin,
        supplier: s.trdnm ?? s.ctin,
        number: i.inum,
        date: iso(i.dt),
        taxable: sum("txval"),
        cgst: sum("cgst"),
        sgst: sum("sgst"),
        igst: sum("igst"),
      });
    }),
  );
}
export function csv(rows: (string | number)[][]) {
  return (
    "\ufeff" +
    rows
      .map((r) =>
        r
          .map((v) => {
            const s = String(v);
            return (
              '"' +
              (
                (typeof v === "string" && /^[\s]*[=+@-]/.test(s) ? "'" : "") + s
              ).replace(/"/g, '""') +
              '"'
            );
          })
          .join(","),
      )
      .join("\r\n")
  );
}
export async function workbook(sheets: Record<string, (string | number)[][]>) {
  const Excel = await excel();
  const wb = new Excel.Workbook();
  for (const [name, rows] of Object.entries(sheets)) {
    const s = wb.addWorksheet(name, {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    s.addRows(rows);
    s.columns.forEach((c) => {
      c.width = 23;
    });
    s.getRow(1).eachCell((c) => {
      c.font = { bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF17604E" },
      };
    });
    if (rows[0]?.length)
      s.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: 1, column: rows[0].length },
      };
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
export async function reconWorkbook(rows: Result[]) {
  const sum = summary(rows);
  const head = ["Category", "Method", "Source", ...columns];
  const groups: Record<string, (string | number)[][]> = {
    Summary: [
      ["Measure", "INR"],
      ["Books ITC", sum.books],
      ["2B ITC", sum.portal],
      ["Matched estimate", sum.eligible],
      ["At risk", sum.atRisk],
      [],
      ["Category", "Rows", "ITC exposure (INR)"],
      ...Object.entries(sum.categories).map(([k, v]) => [k, v.count, v.value]),
      [],
      ["Supplier GSTIN", "ITC discrepancy (INR)"],
      ...sum.topSuppliers,
    ],
    Matched: [head],
    Mismatches: [head],
    "Missing in 2B": [head],
    "Missing in books": [head],
  };
  for (const r of rows) {
    const dest =
      r.category === "MATCHED"
        ? "Matched"
        : r.category === "MISSING_IN_2B"
          ? "Missing in 2B"
          : r.category === "MISSING_IN_BOOKS"
            ? "Missing in books"
            : "Mismatches";
    for (const side of ["books", "portal"] as const)
      for (const i of r[side])
        groups[dest].push([
          r.category,
          r.method,
          side,
          ...columns.map((k) => i[k as keyof Invoice]),
        ]);
  }
  return workbook(groups);
}

// Check the ZIP central directory before ExcelJS inflates untrusted workbooks.
function checkArchive(b: Buffer) {
  let end = b.length - 22;
  for (; end >= Math.max(0, b.length - 65557); end--)
    if (b.readUInt32LE(end) === 0x06054b50) break;
  if (end < 0 || end < b.length - 65557) throw Error("Invalid XLSX archive");
  const entries = b.readUInt16LE(end + 10);
  let offset = b.readUInt32LE(end + 16),
    size = 0;
  if (entries > 3000) throw Error("Too many XLSX members");
  for (let i = 0; i < entries; i++) {
    if (offset + 46 > b.length || b.readUInt32LE(offset) !== 0x02014b50)
      throw Error("Invalid XLSX directory");
    size += b.readUInt32LE(offset + 24);
    if (size > 96 * 1024 * 1024)
      throw Error("Expanded workbook exceeds 96 MiB");
    offset +=
      46 +
      b.readUInt16LE(offset + 28) +
      b.readUInt16LE(offset + 30) +
      b.readUInt16LE(offset + 32);
  }
}
