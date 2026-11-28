import NextAuth from "next-auth";
import { options } from "@/lib/auth";
import { ip, limited } from "@/lib/infra";
const handler = NextAuth(options);
async function dispatch(req: Request, ctx: { params: { nextauth: string[] } }) {
  if (await limited("auth:" + ip(req.headers), 120))
    return new Response(null, { status: 429 });
  return handler(req, ctx);
}
export { dispatch as GET, dispatch as POST };
