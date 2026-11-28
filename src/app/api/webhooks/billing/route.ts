import { z } from "zod";
import { billing } from "@/lib/providers";
import { bounded } from "@/lib/webhooks";
import { limited, ip } from "@/lib/infra";
import { atomic } from "@/lib/db";
export async function POST(req: Request) {
  if (await limited("billing:" + ip(req.headers)))
    return new Response(null, { status: 429 });
  const raw = await bounded(req, 1048576);
  if (!billing().verify(raw, req.headers.get("x-razorpay-signature") ?? ""))
    return new Response(null, { status: 403 });
  const data = z
    .object({
      event: z.string(),
      payload: z.object({
        subscription: z.object({
          entity: z.object({
            id: z.string(),
            status: z.string(),
            notes: z.object({ firmId: z.string().uuid() }),
          }),
        }),
      }),
    })
    .parse(JSON.parse(raw.toString()));
  const sub = data.payload.subscription.entity;
  await atomic(sub.notes.firmId, async (s) => {
    await s.lock("billing");
    const f = await s.get("Firm", s.firmId),
      cfg = { ...(f.settings as Record<string, string>) };
    if (cfg.subscriptionId !== sub.id) throw Error("Unknown subscription");
    const key =
      req.headers.get("x-razorpay-event-id") ?? sub.id + "-" + data.event;
    if (
      (await s.list("AuditLog", { action: "BILLING_EVENT", entity: key }))
        .length
    )
      return;
    await s.update("Firm", s.firmId, {
      settings: { ...cfg, subscriptionStatus: sub.status },
    });
    await s.audit("razorpay", "BILLING_EVENT", key);
  });
  return Response.json({ ok: true });
}
