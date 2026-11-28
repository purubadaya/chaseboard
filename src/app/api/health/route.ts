import { ping } from "@/lib/db";
import { redis } from "@/lib/infra";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    await Promise.all([ping(), redis.ping()]);
    return Response.json({ status: "ok" });
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503 });
  }
}
