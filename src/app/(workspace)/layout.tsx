import Link from "next/link";
import { redirect } from "next/navigation";
import { actor } from "@/lib/auth";
import { SignOut } from "@/components/forms";
export const dynamic = "force-dynamic";
export default async function Workspace({
  children,
}: {
  children: React.ReactNode;
}) {
  const who = await actor();
  if (!who) redirect("/login");
  const f = await who.s.get("Firm", who.s.firmId);
  return (
    <div className="shell">
      <aside>
        <Link className="brand" href="/board">
          <b>CB</b> ChaseBoard
        </Link>
        <nav aria-label="Workspace">
          {[
            ["Chase board", "/board"],
            ["Clients", "/clients"],
            ["Document review", "/review"],
            ["Reconciliation", "/reconciliation"],
            ["Reports", "/reports"],
            ["Settings", "/settings"],
            ["Plan & usage", "/plan"],
            ...(process.env.WA_PROVIDER !== "cloud"
              ? [["Mock WhatsApp", "/dev/mock-whatsapp"]]
              : []),
          ].map(([name, path]) => (
            <Link key={path} href={path}>
              {name}
            </Link>
          ))}
        </nav>
        <div className="firm">
          <strong>{f.name}</strong>
          <small>{who.u.role.toLowerCase()} workspace</small>
          <SignOut />
        </div>
      </aside>
      <main className="content">{children}</main>
    </div>
  );
}
