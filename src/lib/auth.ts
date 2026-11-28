import { getServerSession, type NextAuthOptions } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { limited } from "./infra";
import { login } from "./accounts";
import { tenant } from "./db";
export const options: NextAuthOptions = {
  providers: [
    Credentials({
      name: "Firm credentials",
      credentials: { slug: {}, email: {}, password: {} },
      authorize: async (raw) =>
        (await limited("login", 75)) ? null : login(raw),
    }),
  ],
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        const u = user as typeof user & { firmId: string };
        token.firmId = u.firmId;
      }
      return token;
    },
    async session({ session, token }) {
      Object.assign(session, { firmId: token.firmId, userId: token.sub });
      return session;
    },
  },
};
export async function actor() {
  const session = (await getServerSession(options)) as {
    firmId: string;
    userId: string;
  } | null;
  if (!session?.firmId || !session.userId) return null;
  const s = tenant(session.firmId),
    u = await s.get("User", session.userId);
  return { s, u };
}
