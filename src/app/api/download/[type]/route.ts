import { actor } from "@/lib/auth";
import { scan } from "@/lib/db";
import { read } from "@/lib/infra";
import { csv, reconWorkbook, workbook } from "@/lib/sheets";
import { extraction } from "@/lib/extract";
import { localDay } from "@/lib/chase";
import type { Result } from "@/lib/tax";
export const dynamic = "force-dynamic";
export async function GET(
  req: Request,
  { params }: { params: { type: string } },
) {
  const a = await actor();
  if (!a) return new Response(null, { status: 401 });
  const { s, u } = a,
    q = new URL(req.url).searchParams;
  let data: Buffer,
    name = "",
    mime = "",
    inline = false;
  try {
    switch (params.type) {
      case "document": {
        const d = await s.get("Document", q.get("id") ?? "");
        if (d.status === "DELETED") return new Response(null, { status: 410 });
        data = await read(s.firmId, d.objectKey);
        name =
          "document." +
          (d.mime === "application/pdf" ? "pdf" : d.mime.split("/")[1]);
        mime = d.mime;
        inline = true;
        break;
      }
      case "reconciliation": {
        const run = await s.get("ReconciliationRun", q.get("id") ?? "");
        const rows: Result[] = [];
        for await (const r of scan(s, "ReconciliationRow", { runId: run.id }))
          rows.push(r.data as unknown as Result);
        data = await reconWorkbook(rows);
        name = "reconciliation.xlsx";
        break;
      }
      case "cycles": {
        const from = q.get("from") ?? "",
          to = q.get("to") ?? "9999";
        const rows = [
          ["Client", "Period", "Compliance", "Due date", "Item", "Status"],
        ];
        for await (const cy of scan(s, "Cycle")) {
          const due = localDay(cy.due.getTime());
          if (due < from || due > to) continue;
          const c = await s.get("Client", cy.clientId);
          for (const i of await s.list("CycleItem", { cycleId: cy.id }))
            rows.push([c.name, cy.period, cy.kind, due, i.label, i.status]);
        }
        data = Buffer.from(csv(rows));
        name = "cycle-status.csv";
        break;
      }
      case "extractions": {
        const rows: (string | number)[][] = [
          ["Client", "Document", "Type", "Row", "Field", "Value", "Confidence"],
        ];
        for await (const e of scan(s, "Extraction", { status: "APPROVED" })) {
          const d = await s.get("Document", e.documentId),
            c = await s.get("Client", d.clientId),
            x = extraction.parse(e.data);
          const groups =
            "fields" in x
              ? [x.fields]
              : "transactions" in x
                ? x.transactions
                : [];
          groups.forEach((g, i) =>
            Object.entries(g).forEach(([k, v]) =>
              rows.push([
                c.name,
                d.id,
                x.type,
                i + 1,
                k,
                v.value,
                v.confidence,
              ]),
            ),
          );
        }
        if (q.get("format") === "xlsx") {
          data = await workbook({ Approved: rows });
          name = "approved.xlsx";
        } else {
          data = Buffer.from(csv(rows));
          name = "approved.csv";
        }
        break;
      }
      default:
        return new Response(null, { status: 404 });
    }
    if (!inline)
      await s.audit(u.id, "EXPORT", params.type + ":" + (q.get("id") ?? ""));
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type":
          mime ||
          (name.endsWith(".csv")
            ? "text/csv;charset=utf-8"
            : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
        "Content-Disposition":
          (inline ? "inline" : "attachment") + '; filename="' + name + '"',
        "Cache-Control": "private,no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox; default-src 'none'",
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
