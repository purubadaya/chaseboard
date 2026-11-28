import { z } from "zod";
import { atomic, tenant } from "./db";
import { env, signed } from "./infra";
import { inbound } from "./workflows";
import { settings, whatsapp } from "./providers";
const payload = z.object({
  entry: z.array(
    z.object({
      changes: z.array(
        z.object({
          value: z.object({
            metadata: z.object({ phone_number_id: z.string() }),
            messages: z
              .array(
                z.object({
                  id: z.string().max(400),
                  from: z.string().regex(/^\d{8,15}$/),
                  timestamp: z.coerce.number(),
                  type: z.string(),
                  text: z.object({ body: z.string().max(8192) }).optional(),
                  image: z.object({ id: z.string() }).optional(),
                  document: z.object({ id: z.string() }).optional(),
                }),
              )
              .optional(),
            statuses: z
              .array(z.object({ id: z.string(), status: z.string() }))
              .optional(),
          }),
        }),
      ),
    }),
  ),
});
export async function handleWhatsApp(firm: string, raw: Buffer, sig: string) {
  if (
    !sig.startsWith("sha256=") ||
    !signed(raw, env("WA_APP_SECRET"), sig.slice(7))
  )
    return 403;
  const s = tenant(firm),
    cfg = settings.parse((await s.get("Firm", firm)).settings),
    data = payload.parse(JSON.parse(raw.toString()));
  for (const e of data.entry)
    for (const change of e.changes) {
      const v = change.value;
      if (!cfg.phoneId || cfg.phoneId !== v.metadata.phone_number_id)
        return 403;
      for (const m of v.messages ?? []) {
        if ((await s.list("Message", { waId: m.id })).length) continue;
        const media = m.image ?? m.document;
        await inbound(firm, {
          phone: "+" + m.from,
          id: m.id,
          text: m.text?.body ?? "",
          timestamp: m.timestamp * 1000,
          media: media ? await whatsapp(cfg).media(media.id) : undefined,
        });
      }
      for (const u of v.statuses ?? []) {
        const statuses = ["SENT", "DELIVERED", "READ"];
        await atomic(firm, async (tx) => {
          await tx.lock(u.id);
          const [m] = await tx.list("Message", {
            waId: u.id,
            direction: "OUT",
          });
          const status = u.status.toUpperCase();
          if (
            m &&
            (statuses.indexOf(status) > statuses.indexOf(m.status) ||
              (status === "FAILED" && m.status === "SENT"))
          )
            await tx.update("Message", m.id, { status });
        });
      }
    }
  return 200;
}
export async function bounded(req: Request, limit: number) {
  const reader = req.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const r = await reader.read();
    if (r.done) break;
    size += r.value.length;
    if (size > limit) {
      await reader.cancel();
      throw Error("Request too large");
    }
    chunks.push(r.value);
  }
  return Buffer.concat(chunks);
}
