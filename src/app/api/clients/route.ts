import { actor } from "@/lib/auth";
import { findClients } from "@/lib/db";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const a = await actor();
  if (!a) return new Response(null, { status: 401 });
  return Response.json(
    await findClients(
      a.s.firmId,
      new URL(req.url).searchParams.get("q")?.slice(0, 100) ?? "",
    ),
  );
}
