import { Worker } from "bullmq";
import { atomic, firms, scan, tenant } from "./lib/db";
import { jobs, redis, log, mail, queueConnection } from "./lib/infra";
import {
  deliver,
  meter,
  processDocument,
  queueReminder,
  runRecon,
} from "./lib/workflows";
import { DAY, dayStart, localDay } from "./lib/chase";
async function enqueue(name: string, firm: string, id: string) {
  await jobs().add(
    name,
    { firm, id },
    { jobId: name + "-" + firm + "-" + id, removeOnComplete: true },
  );
}
async function sweep(firm: string, scheduled: boolean) {
  const s = tenant(firm);
  if (scheduled) {
    const rules = await s.list("ReminderRule");
    for await (const c of scan(s, "Cycle")) {
      const days = Math.round((c.due.getTime() - dayStart(Date.now())) / DAY);
      const rule = rules.find((r) => r.days === days);
      if (rule) {
        const client = await s.get("Client", c.clientId);
        await atomic(firm, (tx) =>
          queueReminder(
            tx,
            c.id,
            "scheduler",
            "scheduled-" + c.id + "-" + days,
            client.language === "hi" ? rule.hindi : rule.body,
          ),
        );
      }
    }
    const local = new Date(Date.now() + 19800000);
    if (local.getUTCHours() === 9) {
      await jobs().add(
        "usage",
        { firm },
        { jobId: "usage-" + firm + "-" + localDay(Date.now()) },
      );
      if (local.getUTCDay() === 1)
        await jobs().add(
          "digest",
          { firm },
          { jobId: "digest-" + firm + "-" + localDay(Date.now()) },
        );
    }
  }
  for await (const m of scan(s, "Message", {
    status: "QUEUED",
    direction: "OUT",
  }))
    await enqueue("send", firm, m.id);
  for await (const d of scan(s, "Document", { status: "PROCESSING" }))
    await enqueue("extract", firm, d.id);
  for (const status of ["RUNNING", "QUEUED"])
    for await (const r of scan(s, "ReconciliationRun", { status }))
      await enqueue("reconcile", firm, r.id);
}
async function digest(firm: string) {
  const s = tenant(firm),
    since = Date.now() - 7 * DAY;
  let docs = 0,
    auto = 0,
    sends = 0,
    risk = 0;
  const overdue = new Set<string>();
  for await (const cy of scan(s, "Cycle")) {
    const open = (await s.list("CycleItem", { cycleId: cy.id })).some(
      (i) => !["RECEIVED", "REVIEWED"].includes(i.status),
    );
    if (open && cy.due.getTime() < dayStart(Date.now()))
      overdue.add(cy.clientId);
    if (open && cy.due.getTime() < dayStart(Date.now()) + 7 * DAY) risk++;
  }
  for await (const a of scan(s, "AuditLog")) {
    if (a.createdAt.getTime() < since) break;
    if (a.action === "AUTO_CLASSIFIED") auto++;
    if (a.action === "UPLOAD") docs++;
    if (a.action === "SEND" && (await s.get("Message", a.entity)).cycleId)
      sends++;
  }
  for (const u of await s.list("User", { role: "OWNER" }))
    await mail(
      u.email,
      "ChaseBoard · Weekly collection report",
      `Cycles at risk: ${risk}\nOverdue clients: ${overdue.size}\nDocuments received: ${docs}\nEstimated time saved: ${((auto * 3 + sends) / 60).toFixed(1)} hours.`,
    );
}
const worker = new Worker(
  "chaseboard",
  async (job) => {
    const { firm, id } = job.data;
    switch (job.name) {
      case "tick": {
        let after: string | undefined;
        for (;;) {
          const batch = await firms(after);
          for (const f of batch)
            await jobs().add(
              "scheduled",
              { firm: f.id },
              { jobId: "tick-" + f.id + "-" + Math.floor(Date.now() / 60000) },
            );
          if (batch.length < 100) break;
          after = batch.at(-1)!.id;
        }
        break;
      }
      case "scheduled":
      case "sweep":
        await sweep(firm, job.name === "scheduled");
        break;
      case "send":
        await deliver(firm, id);
        break;
      case "extract":
        await processDocument(firm, id);
        break;
      case "reconcile":
        await runRecon(firm, id);
        break;
      case "usage":
        await meter(tenant(firm));
        break;
      case "digest":
        await digest(firm);
        break;
      default:
        throw Error("Unknown job");
    }
  },
  { connection: queueConnection(), concurrency: 4 },
);
worker.on("failed", (job) => {
  log.warn({ job: job?.name, id: job?.id }, "job failed");
  if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) {
    const s = tenant(job.data.firm ?? "system");
    if (job.name === "extract")
      void s.update(
        "Document",
        job.data.id,
        { status: "FAILED" },
        { status: "PROCESSING" },
      );
    if (job.name === "reconcile")
      void s.update("ReconciliationRun", job.data.id, { status: "FAILED" });
  }
});
jobs()
  .add("tick", {}, { repeat: { every: 60000 }, jobId: "scheduler" })
  .catch(() => process.exit(1));
process.on("SIGTERM", async () => {
  await worker.close();
  await jobs().close();
  await redis.quit();
  process.exit(0);
});
