import { bounded, handleWhatsApp } from "@/lib/webhooks";
import { env, ip, limited } from "@/lib/infra";
export async function GET(req: Request) {
  if (await limited(ip(req.headers)))
    return new Response(null, { status: 429 });
  const q = new URL(req.url).searchParams;
  return q.get("hub.mode") === "subscribe" &&
    q.get("hub.verify_token") === env("WA_VERIFY_TOKEN")
    ? new Response(q.get("hub.challenge"))
    : new Response(null, { status: 403 });
}
export async function POST(
  req: Request,
  { params }: { params: { firm: string } },
) {
  if (await limited("wa:" + ip(req.headers), 600))
    return new Response(null, { status: 429 });
  try {
    return new Response(null, {
      status: await handleWhatsApp(
        params.firm,
        await bounded(req, 1048576),
        req.headers.get("x-hub-signature-256") ?? "",
      ),
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}
