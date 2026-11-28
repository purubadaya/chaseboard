import { z } from "zod";
import { randomUUID } from "node:crypto";
import { env, unseal, signed } from "./infra";
export const settings = z
  .object({
    name: z.string().max(100).optional(),
    replyNumber: z
      .string()
      .regex(/^\+[1-9]\d{7,14}$/)
      .optional(),
    replyEmail: z.string().email().optional(),
    phoneId: z.string().regex(/^\d+$/).optional(),
    token: z.string().optional(),
    quietStart: z.number().int().min(0).max(23).default(21),
    quietEnd: z.number().int().min(0).max(23).default(9),
  })
  .passthrough();
export type Settings = z.infer<typeof settings>;
export type Send = {
  phone: string;
  body: string;
  lang: string;
  template: boolean;
  business: string;
};
export interface WhatsAppProvider {
  send(s: Send): Promise<string>;
  media(id: string): Promise<Buffer>;
}
export class MockProvider implements WhatsAppProvider {
  async send() {
    return "mock-" + randomUUID();
  }
  async media(): Promise<Buffer> {
    throw Error("Attach mock media in the simulator");
  }
}
export class CloudApiProvider implements WhatsAppProvider {
  constructor(private cfg: Settings) {}
  private headers() {
    if (!this.cfg.token) throw Error("Configure WhatsApp token");
    return {
      Authorization:
        "Bearer " + unseal(Buffer.from(this.cfg.token, "base64")).toString(),
      "Content-Type": "application/json",
    };
  }
  private base() {
    return (
      "https://graph.facebook.com/" + (process.env.WA_GRAPH_VERSION ?? "v27.0")
    );
  }
  async send(s: Send) {
    if (!this.cfg.phoneId) throw Error("Configure WhatsApp number ID");
    const payload = s.template
      ? {
          type: "template",
          template: {
            name: "chaseboard_update",
            language: { code: s.lang === "hi" ? "hi" : "en_US" },
            components: [
              {
                type: "body",
                parameters: [
                  { type: "text", text: s.business },
                  {
                    type: "text",
                    text: s.body.replace(/\s+/g, " ").slice(0, 900),
                  },
                ],
              },
            ],
          },
        }
      : { type: "text", text: { body: s.body } };
    const r = await fetch(this.base() + "/" + this.cfg.phoneId + "/messages", {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: s.phone.slice(1),
        ...payload,
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw Error("Provider did not confirm send");
    return z
      .object({ messages: z.array(z.object({ id: z.string() })).min(1) })
      .parse(await r.json()).messages[0].id;
  }
  async media(id: string) {
    const meta = await fetch(this.base() + "/" + encodeURIComponent(id), {
      headers: this.headers(),
      signal: AbortSignal.timeout(15000),
    });
    if (!meta.ok) throw Error("Media metadata unavailable");
    const m = z
      .object({
        url: z.string().url(),
        file_size: z.coerce.number().max(8388608),
      })
      .parse(await meta.json());
    const url = new URL(m.url);
    if (
      url.protocol !== "https:" ||
      !/(^|\.)(facebook\.com|fbcdn\.net|fbsbx\.com)$/.test(url.hostname)
    )
      throw Error("Unexpected media host");
    const r = await fetch(url, {
      headers: this.headers(),
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    });
    if (!r.ok) throw Error("Media unavailable");
    const reader = r.body!.getReader(),
      chunks: Uint8Array[] = [];
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.length;
      if (n > 8388608) {
        await reader.cancel();
        throw Error("Media too large");
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks);
  }
}
export function whatsapp(cfg: Settings): WhatsAppProvider {
  return process.env.WA_PROVIDER === "cloud"
    ? new CloudApiProvider(cfg)
    : new MockProvider();
}
export interface BillingProvider {
  subscribe(
    firm: string,
    quantity: number,
  ): Promise<{ id: string; url: string }>;
  verify(body: Buffer, sig: string): boolean;
}
export class MockBillingProvider implements BillingProvider {
  async subscribe() {
    return { id: "mock-" + randomUUID(), url: "" };
  }
  verify() {
    return false;
  }
}
export class RazorpayProvider implements BillingProvider {
  async subscribe(firm: string, quantity: number) {
    const r = await fetch("https://api.razorpay.com/v1/subscriptions", {
      method: "POST",
      headers: {
        Authorization:
          "Basic " +
          Buffer.from(
            env("RAZORPAY_KEY_ID") + ":" + env("RAZORPAY_KEY_SECRET"),
          ).toString("base64"),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        plan_id: env("RAZORPAY_PLAN_ID"),
        total_count: 12,
        quantity,
        notes: { firmId: firm },
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw Error("Subscription creation failed");
    const d = z
      .object({ id: z.string(), short_url: z.string().url() })
      .parse(await r.json());
    return { id: d.id, url: d.short_url };
  }
  verify(body: Buffer, sig: string) {
    return signed(body, env("RAZORPAY_WEBHOOK_SECRET"), sig);
  }
}
export const billing = (): BillingProvider =>
  process.env.BILLING_PROVIDER === "razorpay"
    ? new RazorpayProvider()
    : new MockBillingProvider();
