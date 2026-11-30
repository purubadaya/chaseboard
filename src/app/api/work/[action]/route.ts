import { randomUUID } from "node:crypto";
import { z } from "zod";
import { actor } from "@/lib/auth";
import { atomic } from "@/lib/db";
import { addClient, invite } from "@/lib/accounts";
import {
  approveDrafts,
  cycle,
  inbound,
  isoDate,
  meter,
  queueReminder,
} from "@/lib/workflows";
import { billing, settings } from "@/lib/providers";
import { extraction, validate } from "@/lib/extract";
import { jobs, put, seal, remove, log, virusScan } from "@/lib/infra";
import { csvRows, records } from "@/lib/sheets";
import { bounded } from "@/lib/webhooks";
export const dynamic = "force-dynamic";
export async function POST(
  req: Request,
  { params }: { params: { action: string } },
) {
  const who = await actor();
  if (!who)
    return Response.json({ error: "Sign in required" }, { status: 401 });
  if (
    req.headers.get("origin") !==
    new URL(process.env.NEXTAUTH_URL ?? req.url).origin
  )
    return Response.json({ error: "Invalid origin" }, { status: 403 });
  const { s, u } = who,
    a = params.action;
  if (
    ["settings", "invite", "rule", "checklist", "subscribe"].includes(a) &&
    u.role !== "OWNER"
  )
    return Response.json({ error: "Owner access required" }, { status: 403 });
  try {
    const bytes = await bounded(req, 34 * 1024 * 1024);
    const form = await new Response(new Uint8Array(bytes), {
      headers: { "content-type": req.headers.get("content-type") ?? "" },
    }).formData();
    const text = (k: string) => String(form.get(k) ?? ""),
      id = (k = "id") => z.string().uuid().parse(text(k)),
      file = async (k: string) => {
        const f = form.get(k);
        if (!f || typeof f === "string" || !f.size || f.size > 16 * 1024 * 1024)
          throw Error("Choose a file up to 16 MiB");
        const bytes = Buffer.from(await f.arrayBuffer());
        await virusScan(bytes);
        return { bytes, name: f.name };
      },
      fid = s.firmId;
    let notice = "Saved",
      url = "";
    switch (a) {
      case "client":
        await addClient(s, Object.fromEntries(form));
        break;
      case "import": {
        const rows = records(
          csvRows((await file("file")).bytes.toString("utf8")),
        );
        if (rows.length > 2000) throw Error("Maximum 2,000 clients per import");
        const errors: string[] = [];
        let count = 0;
        for (const [i, row] of rows.entries()) {
          try {
            await addClient(s, row);
            count++;
          } catch (e) {
            errors.push(
              "Row " +
                (i + 2) +
                ": " +
                (e instanceof z.ZodError
                  ? e.issues
                      .map((v) => v.path.join(".") + " " + v.message)
                      .join(", ")
                  : "duplicate or invalid client"),
            );
          }
        }
        notice = [count + (count === 1 ? " client imported." : " clients imported."), ...errors].join("\n");
        break;
      }
      case "cycle":
        await cycle(fid, u.id, {
          ...Object.fromEntries(form),
          clients: form.getAll("clients"),
        });
        break;
      case "remind":
        await atomic(fid, (tx) =>
          queueReminder(
            tx,
            id(),
            u.id,
            "manual-" + id() + "-" + Math.floor(Date.now() / 60000),
          ),
        );
        notice =
          "Reminder checked against opt-out, pause and outstanding items.";
        break;
      case "snooze":
        await s.update("Cycle", id(), {
          snooze: new Date(isoDate.parse(text("until")) + "T09:00:00+05:30"),
        });
        break;
      case "received":
        await s.update("CycleItem", id(), { status: "RECEIVED" });
        break;
      case "contact": {
        const channel = z.enum(["WHATSAPP", "EMAIL"]).parse(text("channel"));
        const email = text("email").trim()
          ? z.string().email().max(254).parse(text("email").trim())
          : null;
        if (channel === "EMAIL" && !email)
          throw Error("Enter the verified client email");
        await atomic(fid, async (tx) => {
          await tx.lock(id());
          await tx.get("Client", id());
          await tx.update("Client", id(), {
            email,
            contactChannel: channel,
            contactConsent: text("consent") === "on",
          });
          await tx.audit(
            u.id,
            text("consent") === "on"
              ? "CONTACT_PERMISSION_CONFIRMED"
              : "CONTACT_PERMISSION_WITHDRAWN",
            id(),
          );
        });
        break;
      }
      case "reenable":
        await atomic(fid, async (tx) => {
          await tx.lock(id());
          await tx.update("Client", id(), { optOut: false });
          await tx.audit(u.id, "REENABLE_MESSAGES", id());
        });
        break;
      case "active":
        await s.update("Client", id(), {
          active: z.enum(["true", "false"]).parse(text("active")) === "true",
        });
        break;
      case "simulate": {
        if (process.env.WA_PROVIDER === "cloud")
          throw Error("Simulator is disabled in cloud mode");
        const c = await s.get("Client", id("clientId"));
        const f = form.get("file");
        await inbound(fid, {
          id: "mock-" + randomUUID(),
          phone: c.phone,
          text: z.string().max(4096).parse(text("text")),
          media:
            f && typeof f !== "string" && f.size
              ? (await file("file")).bytes
              : undefined,
          hint: z
            .enum(["INVOICE", "SALES_INVOICE", "BANK_STATEMENT", "UNKNOWN"])
            .parse(text("hint")),
        });
        notice = "Inbound message received";
        break;
      }
      case "retry-extraction": {
        const d = await s.get("Document", id());
        if (d.status !== "FAILED")
          throw Error("Only failed documents can be retried");
        const job = await jobs().getJob("extract-" + fid + "-" + d.id);
        if (job && (await job.getState()) === "failed") await job.remove();
        await s.update(
          "Document",
          d.id,
          { status: "PROCESSING" },
          { status: "FAILED" },
        );
        await jobs().add("sweep", { firm: fid });
        break;
      }
      case "review": {
        const eid = id(),
          decision = z.enum(["APPROVED", "REJECTED"]).parse(text("decision")),
          data = extraction.parse(JSON.parse(text("data")));
        const flags = validate(data);
        if (
          decision === "APPROVED" &&
          (data.type === "UNKNOWN" ||
            flags.some(
              (v) => v === "GSTIN checksum" || v === "Invoice arithmetic",
            ))
        )
          throw Error(
            "Correct classification, checksum and arithmetic before approval",
          );
        await atomic(fid, async (tx) => {
          await tx.lock(eid);
          const e = await tx.get("Extraction", eid),
            d = await tx.get("Document", e.documentId);
          const itemId = text("itemId") || d.itemId;
          if (itemId) {
            const i = await tx.get("CycleItem", itemId),
              cy = await tx.get("Cycle", i.cycleId);
            if (cy.clientId !== d.clientId)
              throw Error("Checklist belongs to another client");
            await tx.update("CycleItem", itemId, {
              status: decision === "APPROVED" ? "REVIEWED" : "REJECTED",
            });
          }
          await tx.update("Document", d.id, {
            status: decision,
            itemId,
            docType: data.type,
          });
          await tx.update("Extraction", eid, {
            status: decision,
            data,
            flags,
            reviewer: u.id,
            reviewedAt: new Date(),
          });
          await tx.audit(u.id, decision, eid);
        });
        break;
      }
      case "delete": {
        const d = await s.get("Document", id());
        await atomic(fid, async (tx) => {
          await tx.lock(d.id);
          for (const e of await tx.list("Extraction", { documentId: d.id }))
            await tx.del("Extraction", e.id);
          await tx.update("Document", d.id, { status: "DELETED" });
          await tx.audit(u.id, "DELETE", d.id);
        });
        await remove(fid, d.objectKey);
        break;
      }
      case "mapping":
      case "reconcile": {
        const client = await s.get("Client", id("clientId")),
          map = z
            .record(z.string().max(128))
            .parse(
              JSON.parse(text("mapping") || JSON.stringify(client.mapping)),
            );
        if (a === "mapping") {
          await s.update("Client", client.id, { mapping: map });
          break;
        }
        const p = await file("portal"),
          inputPrefix = "recon/" + randomUUID(),
          inputKey = inputPrefix + "/manifest.json",
          portal = { name: p.name.slice(-120), key: inputPrefix + "/portal" };
        await put(fid, portal.key, p.bytes);
        let books = null;
        if (text("source") !== "approved") {
          const b = await file("books");
          books = { name: b.name.slice(-120), key: inputPrefix + "/books" };
          await put(fid, books.key, b.bytes);
        }
        await put(
          fid,
          inputKey,
          Buffer.from(
            JSON.stringify({ version: 2, portal, books, mapping: map }),
          ),
        );
        await s.update("Client", client.id, { mapping: map });
        const run = await s.add("ReconciliationRun", {
          clientId: client.id,
          inputKey,
        });
        url = "/reconciliation/" + run.id;
        break;
      }
      case "draft": {
        const r = await s.get("ReconciliationRow", id());
        if (r.messageId || !r.draft) throw Error("Draft no longer editable");
        await s.update(
          "ReconciliationRow",
          r.id,
          { draft: z.string().trim().min(1).max(900).parse(text("draft")) },
          { messageId: null },
        );
        break;
      }
      case "approve":
        await approveDrafts(
          fid,
          u.id,
          z.array(z.string().uuid()).min(1).max(500).parse(form.getAll("ids")),
        );
        notice = "Approved and queued for delivery during sending hours";
        break;
      case "invite":
        await invite(s, text("email"));
        notice = "Invitation emailed";
        break;
      case "settings": {
        await atomic(fid, async (tx) => {
          await tx.lock("settings");
          const f = await tx.get("Firm", fid),
            cfg = settings.parse(f.settings);
          const start = z.coerce
              .number()
              .int()
              .min(0)
              .max(23)
              .parse(text("quietStart")),
            end = z.coerce
              .number()
              .int()
              .min(0)
              .max(23)
              .parse(text("quietEnd"));
          if (start < 9 || start > 21 || end < 9 || end >= start)
            throw Error("Quiet hours must include 21:00–09:00 IST");
          const updated = settings.parse({
            ...cfg,
            name: text("name"),
            quietStart: start,
            quietEnd: end,
            replyNumber: text("replyNumber").trim() || undefined,
            replyEmail: text("replyEmail").trim() || undefined,
            ...(text("phoneId") ? { phoneId: text("phoneId") } : {}),
          });
          if (text("token"))
            updated.token = seal(Buffer.from(text("token"))).toString("base64");
          await tx.update("Firm", fid, {
            settings: JSON.parse(JSON.stringify(updated)),
          });
        });
        break;
      }
      case "rule": {
        const r = z
          .object({
            days: z.coerce.number().int().min(0).max(90),
            body: z.string().trim().min(1).max(400),
            hindi: z.string().trim().min(1).max(400),
          })
          .parse(Object.fromEntries(form));
        if (text("id")) await s.update("ReminderRule", id(), r);
        else await s.add("ReminderRule", r);
        break;
      }
      case "checklist": {
        const t = await s.get("ChecklistTemplate", id("templateId"));
        const values = {
          label: z.string().trim().min(1).max(100).parse(text("label")),
          docType: z
            .enum(["INVOICE", "SALES_INVOICE", "BANK_STATEMENT", "UNKNOWN"])
            .parse(text("docType")),
        };
        if (text("id")) await s.update("ChecklistItem", id(), values);
        else await s.add("ChecklistItem", { templateId: t.id, ...values });
        break;
      }
      case "subscribe": {
        const count = await meter(s);
        if (!count) throw Error("Add an active client first");
        await atomic(fid, async (tx) => {
          await tx.lock("billing");
          const f = await tx.get("Firm", fid),
            cfg = f.settings as Record<string, string>;
          if (cfg.subscriptionId) {
            url = cfg.subscriptionUrl ?? "";
            return;
          }
          const sub = await billing().subscribe(fid, count);
          await tx.update("Firm", fid, {
            settings: {
              ...cfg,
              subscriptionId: sub.id,
              subscriptionUrl: sub.url,
              subscriptionStatus: "created",
            },
          });
          url = sub.url;
        });
        break;
      }
      default:
        return Response.json({ error: "Unknown action" }, { status: 404 });
    }
    if (["reconcile", "remind"].includes(a))
      await jobs().add("sweep", { firm: fid });
    return Response.json({ notice, url });
  } catch (e) {
    log.info({ action: a }, "action rejected");
    const safe =
      e instanceof z.ZodError
        ? e.issues.map((i) => i.path.join(".") + " " + i.message).join(", ")
        : e instanceof Error &&
            !/prisma|query|database|SQL|unique constraint|invalid input syntax|\n/i.test(
              e.message,
            )
          ? e.message
          : "Unable to save. Check for duplicate or invalid values.";
    return Response.json({ error: safe.slice(0, 320) }, { status: 400 });
  }
}
