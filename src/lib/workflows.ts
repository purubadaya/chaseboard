import { randomUUID } from "node:crypto";
import { z } from "zod";
import { atomic, scan, tenant, type Store } from "./db";
import { kind } from "./accounts";
import {
  DAY,
  dayStart,
  intent,
  inWindow,
  localDay,
  nextAllowed,
} from "./chase";
import { inspect, jobs, put, read, mail } from "./infra";
import { extractor, extraction, validate } from "./extract";
import { settings, whatsapp } from "./providers";
import { draft, reconcile, summary, type Invoice } from "./tax";
import { invoice, mapRows, tabular, portalJSON } from "./sheets";
export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (s) => !isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s),
  );
export async function cycle(firm: string, actor: string, raw: unknown) {
  const a = z
    .object({
      clients: z.array(z.string().uuid()).min(1).max(500),
      kind,
      period: z.string().regex(/^\d{4}-(0[1-9]|1[012])$/),
      due: isoDate,
    })
    .parse(raw);
  return atomic(firm, async (s) => {
    const [template] = await s.list("ChecklistTemplate", { kind: a.kind });
    if (!template) throw Error("Missing checklist");
    const items = await s.list("ChecklistItem", { templateId: template.id });
    if (!items.length) throw Error("Add a checklist item first");
    for (const clientId of new Set(a.clients)) {
      const c = await s.get("Client", clientId);
      if (!c.active) continue;
      await s.lock(clientId);
      if (
        (await s.list("Cycle", { clientId, period: a.period, kind: a.kind }))
          .length
      )
        continue;
      const cy = await s.add("Cycle", {
        clientId,
        staffId: actor,
        kind: a.kind,
        period: a.period,
        due: new Date(a.due + "T00:00:00+05:30"),
      });
      for (const item of items)
        await s.add("CycleItem", {
          cycleId: cy.id,
          label: item.label,
          docType: item.docType,
        });
    }
  });
}
export async function queueReminder(
  s: Store,
  id: string,
  actor: string,
  key: string,
  body?: string,
) {
  const cy = await s.get("Cycle", id);
  await s.lock(cy.clientId);
  const c = await s.get("Client", cy.clientId);
  if (c.optOut || !c.active || (cy.snooze && cy.snooze > new Date())) return;
  const open = (await s.list("CycleItem", { cycleId: id })).filter((i) =>
    ["PENDING", "REQUESTED", "REJECTED"].includes(i.status),
  );
  if (!open.length) return;
  if ((await s.list("Message", { key })).length) return;
  const text =
    (body ?? (c.language === "hi" ? "कृपया साझा करें" : "Please share")) +
    " " +
    open.map((i) => i.label).join(", ") +
    " · " +
    cy.kind +
    " · " +
    cy.period;
  await s.add("Message", {
    clientId: c.id,
    cycleId: id,
    key,
    direction: "OUT",
    status: "QUEUED",
    body: text,
    approvedBy: actor,
  });
}
export async function inbound(
  firm: string,
  raw: {
    phone: string;
    id: string;
    text: string;
    media?: Buffer;
    hint?: string;
    timestamp?: number;
  },
) {
  const s = tenant(firm),
    [client] = await s.list("Client", { phone: raw.phone });
  if (!client) return;
  const mime = raw.media ? await inspect(raw.media) : null;
  await atomic(firm, async (tx) => {
    await tx.lock(client.id);
    if ((await tx.list("Message", { waId: raw.id })).length) return;
    const time = new Date(Math.min(raw.timestamp ?? Date.now(), Date.now())),
      c = await tx.get("Client", client.id);
    const action = intent(raw.text);
    const msg = await tx.add("Message", {
      clientId: c.id,
      key: "in-" + raw.id,
      waId: raw.id,
      direction: "IN",
      intent: action,
      status: "RECEIVED",
      body: raw.text,
      sentAt: time,
    });
    await tx.update("Client", c.id, {
      lastInbound: c.lastInbound && c.lastInbound > time ? c.lastInbound : time,
      ...(action === "STOP" ? { optOut: true } : {}),
    });
    if (action === "STOP") {
      const queued: string[] = [];
      for await (const m of scan(tx, "Message", {
        clientId: c.id,
        status: "QUEUED",
        direction: "OUT",
      }))
        queued.push(m.id);
      for (const id of queued)
        await tx.update(
          "Message",
          id,
          { status: "SUPPRESSED" },
          { status: "QUEUED" },
        );
      await tx.audit("client", "OPT_OUT", c.id);
    }
    if (action === "PROMISE")
      for await (const cy of scan(tx, "Cycle", { clientId: c.id }))
        await tx.update("Cycle", cy.id, {
          snooze: new Date(dayStart(time.getTime()) + DAY + 9 * 3600000),
        });
    if (raw.media && mime) {
      const objectKey = "documents/" + randomUUID();
      await put(firm, objectKey, raw.media);
      const doc = await tx.add("Document", {
        clientId: c.id,
        messageId: msg.id,
        objectKey,
        mime,
        docType: raw.hint ?? "INVOICE",
      });
      await tx.audit("client", "UPLOAD", doc.id);
    }
  });
  await jobs().add("sweep", { firm });
}
export async function processDocument(firm: string, id: string) {
  const s = tenant(firm),
    d = await s.get("Document", id);
  if (d.status !== "PROCESSING") return;
  const data = extraction.parse(
      await extractor().extract(
        await read(firm, d.objectKey),
        d.mime,
        d.docType,
      ),
    ),
    flags = validate(data);
  await atomic(firm, async (tx) => {
    await tx.lock(d.clientId);
    if ((await tx.get("Document", id)).status !== "PROCESSING") return;
    const matches: string[] = [];
    if (
      data.type !== "UNKNOWN" &&
      data.confidence >= Number(process.env.CONFIDENCE_THRESHOLD ?? 0.85)
    )
      for await (const cy of scan(tx, "Cycle", { clientId: d.clientId })) {
        for (const i of await tx.list("CycleItem", {
          cycleId: cy.id,
          docType: data.type,
        }))
          if (["PENDING", "REQUESTED", "REJECTED"].includes(i.status))
            matches.push(i.id);
      }
    const itemId = matches.length === 1 ? matches[0] : null;
    if (itemId) await tx.update("CycleItem", itemId, { status: "RECEIVED" });
    else flags.push("Select the checklist item");
    await tx.update("Document", id, {
      docType: data.type,
      itemId,
      status: "NEEDS_REVIEW",
    });
    await tx.add("Extraction", {
      documentId: id,
      data,
      confidence: data.confidence,
      flags,
    });
    if (itemId) await tx.audit("worker", "AUTO_CLASSIFIED", id);
  });
}
export async function deliver(firm: string, id: string) {
  const s = tenant(firm),
    m = await s.get("Message", id);
  if (m.status !== "QUEUED") return;
  // Durable claim before I/O. A crash after the claim is never automatically resent.
  const claimed = await atomic(firm, async (tx) => {
    await tx.lock(m.clientId);
    const c = await tx.get("Client", m.clientId),
      f = await tx.get("Firm", firm),
      cfg = settings.parse(f.settings);
    if (
      c.optOut ||
      !c.active ||
      (!c.contactConsent &&
        (c.contactChannel === "EMAIL" ||
          process.env.WA_PROVIDER === "cloud" ||
          process.env.PUBLIC_DEPLOYMENT === "true"))
    ) {
      await tx.update(
        "Message",
        id,
        { status: "SUPPRESSED" },
        { status: "QUEUED" },
      );
      return false;
    }
    if (nextAllowed(Date.now(), cfg.quietStart, cfg.quietEnd) > Date.now())
      return false;
    if (m.cycleId) {
      const cy = await tx.get("Cycle", m.cycleId);
      if (cy.snooze && cy.snooze > new Date()) return false;
      const items = await tx.list("CycleItem", { cycleId: cy.id });
      if (items.every((i) => ["RECEIVED", "REVIEWED"].includes(i.status))) {
        await tx.update("Message", id, { status: "SUPPRESSED" });
        return false;
      }
    }
    return !!(await tx.update(
      "Message",
      id,
      { status: "SENDING" },
      { status: "QUEUED" },
    ));
  });
  if (!claimed) return;
  await atomic(firm, async (tx) => {
    await tx.lock(m.clientId);
    const c = await tx.get("Client", m.clientId),
      f = await tx.get("Firm", firm),
      cfg = settings.parse(f.settings);
    if (
      c.optOut ||
      !c.active ||
      (!c.contactConsent &&
        (c.contactChannel === "EMAIL" ||
          process.env.WA_PROVIDER === "cloud" ||
          process.env.PUBLIC_DEPLOYMENT === "true"))
    ) {
      await tx.update("Message", id, { status: "SUPPRESSED" });
      return;
    }
    const now = Date.now();
    const paused = m.cycleId ? (await tx.get("Cycle", m.cycleId)).snooze : null;
    if (
      nextAllowed(now, cfg.quietStart, cfg.quietEnd) > now ||
      (paused && paused.getTime() > now)
    ) {
      await tx.update("Message", id, { status: "QUEUED" });
      return;
    }
    const template = !inWindow(c.lastInbound, now);
    const email = c.contactChannel === "EMAIL";
    if (
      email &&
      (!c.email ||
        !cfg.replyNumber ||
        !cfg.replyEmail ||
        (process.env.PUBLIC_DEPLOYMENT === "true" &&
          (!process.env.SMTP_URL ||
            process.env.SMTP_URL.includes("mail:1025"))))
    ) {
      await tx.update("Message", id, {
        status: "CONFIG_REQUIRED",
        channel: "EMAIL",
      });
      await tx.audit("worker", "EMAIL_CONFIGURATION_REQUIRED", id);
      return;
    }
    let waId: string | null = null;
    try {
      if (email) {
        const link = "https://wa.me/" + cfg.replyNumber!.slice(1);
        const instructions =
          c.language === "hi"
            ? "इस ईमेल का जवाब दें या WhatsApp पर संपर्क करें: "
            : "Reply to this email or contact the firm on WhatsApp: ";
        await mail(
          c.email!,
          cfg.name ?? f.name,
          [
            m.body,
            "",
            instructions + link,
            "",
            c.language === "hi"
              ? "रिमाइंडर बंद करने के लिए फर्म को बताएं।"
              : "To stop reminders, reply and ask the firm to pause them.",
          ].join("\n"),
          cfg.replyEmail,
        );
      } else
        waId = await whatsapp(cfg).send({
          phone: c.phone,
          body: m.body,
          lang: c.language,
          template,
          business: cfg.name ?? f.name,
        });
    } catch {
      await tx.update("Message", id, { status: "UNCERTAIN" });
      await tx.audit("worker", "SEND_UNCERTAIN", id);
      return;
    }
    await tx.update("Message", id, {
      waId,
      status: "SENT",
      sentAt: new Date(),
      channel: c.contactChannel,
      template: !email && template ? "chaseboard_update" : null,
    });
    await tx.audit(m.approvedBy ?? "worker", "SEND", id);
    if (m.cycleId)
      for (const i of await tx.list("CycleItem", { cycleId: m.cycleId }))
        if (i.status === "PENDING")
          await tx.update("CycleItem", i.id, { status: "REQUESTED" });
  });
}
export async function runRecon(firm: string, id: string) {
  const s = tenant(firm),
    run = await s.get("ReconciliationRun", id);
  if (run.status === "DONE") return;
  await s.update("ReconciliationRun", id, { progress: 10, status: "RUNNING" });
  const raw = JSON.parse((await read(firm, run.inputKey)).toString());
  let data: { books: Invoice[]; portal: Invoice[] };
  if (raw.version === 2) {
    const source = z.object({ name: z.string(), key: z.string() });
    const input = z
      .object({
        books: source.nullable(),
        portal: source,
        mapping: z.record(z.string()),
      })
      .parse(raw);
    const p = await read(firm, input.portal.key);
    const portal = input.portal.name.toLowerCase().endsWith(".json")
      ? portalJSON(p.toString())
      : mapRows(await tabular(p, input.portal.name));
    const books = input.books
      ? mapRows(
          await tabular(await read(firm, input.books.key), input.books.name),
          input.mapping,
        )
      : await booksFromApproved(s, run.clientId);
    data = { books, portal };
  } else
    data = z
      .object({ books: invoice.array(), portal: invoice.array() })
      .parse(raw);
  if (Math.max(data.books.length, data.portal.length) > 50000)
    throw Error("Maximum 50,000 rows per source");
  const c = await s.get("Client", run.clientId),
    rows = reconcile(data.books, data.portal);
  await s.update("ReconciliationRun", id, { progress: 70 });
  await atomic(firm, async (tx) => {
    await tx.lock(id);
    if ((await tx.get("ReconciliationRun", id)).status === "DONE") return;
    for (let start = 0; start < rows.length; start += 500)
      await tx.bulkRows(
        rows.slice(start, start + 500).map((r) => ({
          firmId: firm,
          runId: id,
          category: r.category,
          data: r,
          draft: draft(r, c.language),
        })),
      );
    await tx.update("ReconciliationRun", id, {
      summary: summary(rows),
      status: "DONE",
      progress: 100,
    });
  });
}
export async function approveDrafts(
  firm: string,
  actor: string,
  ids: string[],
) {
  await atomic(firm, async (s) => {
    for (const id of [...new Set(ids)].sort()) {
      await s.lock(id);
      const r = await s.get("ReconciliationRow", id);
      if (!r.draft || r.messageId) continue;
      const run = await s.get("ReconciliationRun", r.runId),
        c = await s.get("Client", run.clientId);
      if (c.optOut || !c.active) throw Error("Client has disabled messages");
      const m = await s.add("Message", {
        clientId: c.id,
        key: "row-" + id,
        body: r.draft,
        status: "QUEUED",
        direction: "OUT",
        approvedBy: actor,
      });
      await s.update("ReconciliationRow", id, { messageId: m.id });
      await s.audit(actor, "APPROVE_DRAFT", id);
    }
  });
  await jobs().add("sweep", { firm });
}
export async function booksFromApproved(s: Store, clientId: string) {
  const out: Invoice[] = [];
  for await (const d of scan(s, "Document", {
    clientId,
    docType: "INVOICE",
    status: "APPROVED",
  })) {
    const [e] = await s.list("Extraction", {
      documentId: d.id,
      status: "APPROVED",
    });
    if (e) {
      const x = extraction.parse(e.data);
      if ("fields" in x)
        out.push(
          invoice.parse(
            Object.fromEntries(
              Object.entries(x.fields).map(([k, v]) => [k, v.value]),
            ),
          ),
        );
    }
  }
  return out;
}
export async function meter(s: Store) {
  const period = localDay(Date.now()).slice(0, 7);
  for await (const c of scan(s, "Client", { active: true })) {
    await atomic(s.firmId, async (tx) => {
      await tx.lock("usage" + c.id);
      if (!(await tx.list("UsageMeter", { period, clientId: c.id })).length)
        await tx.add("UsageMeter", { period, clientId: c.id });
    });
  }
  let count = 0;
  for await (const _ of scan(s, "UsageMeter", { period })) count++;
  return count;
}
