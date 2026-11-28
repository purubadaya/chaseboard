import { beforeAll, describe, it, expect, vi } from "vitest";
import { randomUUID, createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { signup, addClient } from "../../src/lib/accounts";
import { resolveFirm, tenant, atomic, type Store } from "../../src/lib/db";
import { handleWhatsApp } from "../../src/lib/webhooks";
import { put } from "../../src/lib/infra";
import { portalJSON, mapRows, tabular } from "../../src/lib/sheets";
import { approveDrafts, runRecon, deliver } from "../../src/lib/workflows";
describe("database, queue, object storage and verified callbacks", () => {
  let a: Store, b: Store, client: string, owner: string;
  beforeAll(async () => {
    for (const name of ["one", "two"]) {
      const slug = "test-" + randomUUID(),
        uid = await signup({
          name,
          slug,
          email: "owner@qa.example",
          password: randomUUID(),
        });
      const s = tenant((await resolveFirm(slug))!);
      if (name === "two") {
        b = s;
        continue;
      }
      a = s;
      owner = uid;
      client = (
        await addClient(s, {
          name: "Private client",
          gstin: "27AAPFU0939F1ZV",
          phone: "+919000000001",
        })
      ).id;
      await s.update("Firm", s.firmId, { settings: { phoneId: "12345" } });
    }
  });
  it("isolates reads, writes and references", async () => {
    await expect(b.get("Client", client)).rejects.toThrow();
    expect(await b.update("Client", client, { active: false })).toBe(0);
    expect(await b.list("Client", { id: client })).toEqual([]);
    await expect(
      b.add("Message", {
        clientId: client,
        key: randomUUID(),
        body: "test",
        direction: "OUT",
        status: "QUEUED",
      }),
    ).rejects.toThrow();
  });
  it("validates signatures, deduplicates STOP and blocks pending sends", async () => {
    process.env.WA_APP_SECRET = randomUUID();
    const raw = Buffer.from(
      JSON.stringify({
        entry: [
          {
            changes: [
              {
                value: {
                  metadata: { phone_number_id: "12345" },
                  messages: [
                    {
                      id: "in-stop",
                      from: "919000000001",
                      type: "text",
                      timestamp: Math.floor(Date.now() / 1000),
                      text: { body: "STOP" },
                    },
                  ],
                },
              },
            ],
          },
        ],
      }),
    );
    expect(await handleWhatsApp(a.firmId, raw, "bad")).toBe(403);
    const sig =
      "sha256=" +
      createHmac("sha256", process.env.WA_APP_SECRET).update(raw).digest("hex");
    await handleWhatsApp(a.firmId, raw, sig);
    await handleWhatsApp(a.firmId, raw, sig);
    expect(await a.list("Message", { waId: "in-stop" })).toHaveLength(1);
    expect((await a.get("Client", client)).optOut).toBe(true);
    const m = await a.add("Message", {
      clientId: client,
      body: "test",
      key: "suppression",
      direction: "OUT",
      status: "QUEUED",
    });
    await deliver(a.firmId, m.id);
    expect((await a.get("Message", m.id)).status).toBe("SUPPRESSED");
  });
  it("persists reconciliation once and requires explicit draft approval", async () => {
    await a.update("Client", client, { optOut: false });
    const books = mapRows(
        await tabular(
          await readFile("public/samples/purchase-register.csv"),
          "books.csv",
        ),
      ),
      portal = portalJSON(
        await readFile("public/samples/gstr-2b.json", "utf8"),
      );
    const inputKey = "test/" + randomUUID();
    await put(
      a.firmId,
      inputKey,
      Buffer.from(JSON.stringify({ books, portal })),
    );
    const run = await a.add("ReconciliationRun", {
      clientId: client,
      inputKey,
    });
    await runRecon(a.firmId, run.id);
    const rows = await a.list("ReconciliationRow", { runId: run.id });
    expect(rows.length).toBeGreaterThan(1);
    await runRecon(a.firmId, run.id);
    expect(await a.list("ReconciliationRow", { runId: run.id })).toHaveLength(
      rows.length,
    );
    const draft = rows.find((r) => r.draft)!;
    expect(draft.messageId).toBeNull();
    await approveDrafts(a.firmId, owner, [draft.id]);
    await approveDrafts(a.firmId, owner, [draft.id]);
    expect(await a.list("Message", { key: "row-" + draft.id })).toHaveLength(1);
    expect(
      await a.list("AuditLog", { action: "APPROVE_DRAFT", entity: draft.id }),
    ).toHaveLength(1);
  });
  it("confirms a mock send once during permitted hours", async () => {
    const clock = vi
      .spyOn(Date, "now")
      .mockReturnValue(Date.parse("2026-11-20T08:00:00Z"));
    try {
      const message = await a.add("Message", {
        clientId: client,
        key: "daytime",
        body: "Approved test draft",
        direction: "OUT",
        status: "QUEUED",
        approvedBy: owner,
      });
      await deliver(a.firmId, message.id);
      await deliver(a.firmId, message.id);
      expect((await a.get("Message", message.id)).status).toBe("SENT");
      expect(
        await a.list("AuditLog", { action: "SEND", entity: message.id }),
      ).toHaveLength(1);
    } finally {
      clock.mockRestore();
    }
  });
  it("rolls back failed transactions", async () => {
    await expect(
      atomic(a.firmId, async (s) => {
        await s.audit(owner, "ROLLBACK", "test");
        throw Error("rollback");
      }),
    ).rejects.toThrow();
    expect(await a.list("AuditLog", { action: "ROLLBACK" })).toEqual([]);
  });
});
