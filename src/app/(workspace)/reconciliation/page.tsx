import Link from "next/link";
import {
  Title,
  session,
  Pager,
  Badge,
  Warn,
  pageNo,
} from "@/components/shared";
import { Form, ClientPicker, Refresh } from "@/components/forms";
export default async function Recons({
  searchParams: q,
}: {
  searchParams: { page?: string };
}) {
  const { s } = await session(),
    p = pageNo(q.page),
    runs = await s.list("ReconciliationRun", {}, p, 25);
  return (
    <>
      <Title
        title="GSTR-2B reconciliation"
        sub="Compare purchase invoices, review differences and prepare follow-ups."
      />
      <Warn />
      <div className="tabs">
        <a download href="/samples/purchase-register.csv">
          Sample purchase register
        </a>
        <a download href="/samples/gstr-2b.json">
          Sample GSTR-2B
        </a>
      </div>
      <details className="panel" open={!runs.length}>
        <summary>New reconciliation</summary>
        <Form action="reconcile" label="Run reconciliation">
          <ClientPicker />
          <label>
            GSTR-2B JSON or Excel
            <input name="portal" type="file" accept=".json,.xlsx" required />
          </label>
          <label>
            Books source
            <select name="source">
              <option value="file">Purchase register file</option>
              <option value="approved">Approved invoice extractions</option>
            </select>
          </label>
          <label>
            Purchase register CSV or Excel
            <input name="books" type="file" accept=".csv,.xlsx" />
          </label>
          <p>
            Set custom column names in the client’s settings before importing.
          </p>
        </Form>
      </details>
      <section className="panel">
        <h2>Recent runs</h2>
        {await Promise.all(
          runs.map(async (r) => (
            <article className="event" key={r.id}>
              <Link href={"/reconciliation/" + r.id}>
                {(await s.get("Client", r.clientId)).name}
              </Link>{" "}
              <Badge value={r.status} />
              <small>
                {r.createdAt.toISOString().slice(0, 10)} · {r.progress}%
              </small>
            </article>
          )),
        )}
        {!runs.length && <p>No reconciliations yet.</p>}
        <Pager base="/reconciliation" page={p} more={runs.length === 25} />
      </section>
      <Refresh />
    </>
  );
}
