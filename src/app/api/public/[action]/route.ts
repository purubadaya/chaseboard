import { z } from "zod";
import { signup, join } from "@/lib/accounts";
import { ip, limited } from "@/lib/infra";
import { bounded } from "@/lib/webhooks";
export async function POST(
  req: Request,
  { params }: { params: { action: string } },
) {
  if (await limited("register:" + ip(req.headers), 15))
    return Response.json({ error: "Try again later" }, { status: 429 });
  try {
    const body = JSON.parse((await bounded(req, 4096)).toString());
    if (params.action === "signup") await signup(body);
    else if (params.action === "join") {
      const a = z
        .object({
          firm: z.string().uuid(),
          token: z.string().regex(/^[a-f0-9]{64}$/),
          password: z.string(),
        })
        .parse(body);
      await join(a.firm, a.token, a.password);
    } else return new Response(null, { status: 404 });
    return Response.json({ ok: true });
  } catch {
    return Response.json(
      {
        error: "Check the details. The firm slug or account may already exist.",
      },
      { status: 400 },
    );
  }
}
