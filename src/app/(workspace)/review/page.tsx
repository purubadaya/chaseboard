import Link from "next/link";
import {
  Title,
  session,
  Pager,
  Badge,
  Warn,
  pageNo,
} from "@/components/shared";
import { Refresh, Form } from "@/components/forms";
export default async function Review({
  searchParams: q,
}: {
  searchParams: { page?: string; status?: string };
}) {
  const { s } = await session(),
    p = pageNo(q.page),
    status = q.status ?? "PENDING",
    rows = await s.list("Extraction", { status }, p, 25),
    processing = await s.list("Document", { status: "PROCESSING" }, p, 25),
    failed = await s.list("Document", { status: "FAILED" }, p, 25);
  return (
    <>
      <Title
        title="Document review"
        sub="Check extracted values against the original document."
      />
      <Warn />
      {status === "PENDING" && processing.length > 0 && (
        <p role="status">Extracting {processing.length} documents…</p>
      )}
      {status === "PENDING" &&
        failed.map((d) => (
          <section className="panel" key={d.id}>
            <p>Extraction failed. Check the configured extractor and retry.</p>
            <Form action="retry-extraction" label="Retry extraction">
              <input type="hidden" name="id" value={d.id} />
            </Form>
          </section>
        ))}
      <div className="tabs">
        {["PENDING", "APPROVED", "REJECTED"].map((v) => (
          <Link key={v} href={"/review?status=" + v}>
            {v.toLowerCase()}
          </Link>
        ))}
      </div>
      <section className="panel">
        {await Promise.all(
          rows.map(async (e) => {
            const d = await s.get("Document", e.documentId),
              c = await s.get("Client", d.clientId);
            return (
              <article className="event" key={e.id}>
                <Link href={"/review/" + e.id}>
                  {c.name} · {d.docType.replaceAll("_", " ")}
                </Link>{" "}
                <Badge value={e.status} />
                <small>
                  {Math.round(e.confidence * 100)}% classification confidence ·{" "}
                  {Array.isArray(e.flags) ? e.flags.length : 0} flags
                </small>
              </article>
            );
          }),
        )}
        {!rows.length && <p>No documents in this queue.</p>}
        <Pager base="/review" query={q} page={p} more={rows.length === 25} />
      </section>
      <Refresh />
    </>
  );
}
