import Link from "next/link";
import { actor } from "@/lib/auth";
import { redirect } from "next/navigation";
export async function session() {
  const who = await actor();
  if (!who) redirect("/login");
  return who;
}
export function Title({
  title,
  sub,
  children,
}: {
  title: string;
  sub?: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="title">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {children}
    </header>
  );
}
export function Pager({
  page,
  more,
  base,
  query = {},
}: {
  page: number;
  more: boolean;
  base: string;
  query?: Record<string, string | undefined>;
}) {
  const href = (p: number) =>
    base +
    "?" +
    new URLSearchParams({
      ...Object.fromEntries(
        Object.entries(query).filter(
          (v): v is [string, string] => typeof v[1] === "string",
        ),
      ),
      page: String(p),
    }).toString();
  return (
    <div className="pager">
      {page > 1 && <Link href={href(page - 1)}>← Previous</Link>}
      <span>Page {page}</span>
      {more && <Link href={href(page + 1)}>Next →</Link>}
    </div>
  );
}
export const pageNo = (s?: string) =>
  Math.min(100000, Math.max(1, parseInt(s ?? "1", 10) || 1));
export function Badge({ value }: { value: string }) {
  return (
    <span className={"badge " + value.toLowerCase()}>
      {value.toLowerCase().replaceAll("_", " ")}
    </span>
  );
}
export const Warn = () => (
  <p className="warning">AI-assisted, verify before filing</p>
);
export const Hidden = ({ id, name = "id" }: { id: string; name?: string }) => (
  <input name={name} type="hidden" value={id} />
);
export const kinds = ["GSTR-1", "GSTR-3B", "TDS"];
