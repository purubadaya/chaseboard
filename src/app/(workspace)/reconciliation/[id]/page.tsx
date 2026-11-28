import {
  Title,
  session,
  Pager,
  Badge,
  Hidden,
  Warn,
  pageNo,
} from "@/components/shared";
import { Form, Refresh } from "@/components/forms";
import { type Result, summary } from "@/lib/tax";
const money = (v: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(
    v,
  );
export default async function Run({
  params,
  searchParams: q,
}: {
  params: { id: string };
  searchParams: { page?: string; category?: string };
}) {
  const { s } = await session(),
    run = await s.get("ReconciliationRun", params.id),
    p = pageNo(q.page),
    rows = await s.list(
      "ReconciliationRow",
      { runId: run.id, ...(q.category ? { category: q.category } : {}) },
      p,
      25,
    ),
    stats = run.summary as unknown as ReturnType<typeof summary>;
  return (
    <>
      <Title
        title="Reconciliation results"
        sub={(await s.get("Client", run.clientId)).name}
      >
        <a
          className="button"
          href={"/api/download/reconciliation?id=" + run.id}
        >
          Export Excel
        </a>
      </Title>
      <Warn />
      {run.status !== "DONE" ? (
        <section className="panel">
          <Badge value={run.status} />
          <p>Processing progress · {run.progress}%</p>
          <progress value={run.progress} max={100} />
          <Refresh active={run.status !== "FAILED"} />
        </section>
      ) : (
        <>
          <div className="stats">
            {Object.entries({
              "Books ITC": stats.books,
              "2B ITC": stats.portal,
              "Matched estimate": stats.eligible,
              "At risk": stats.atRisk,
            }).map(([k, v]) => (
              <section key={k}>
                <small>{k}</small>
                <strong>{money(v)}</strong>
              </section>
            ))}
          </div>
          <div className="grid2">
            <details className="panel">
              <summary>Category totals</summary>
              {Object.entries(stats.categories).map(([k, v]) => (
                <p key={k}>
                  {k} · {v.count} · {money(v.value)}
                </p>
              ))}
            </details>
            <details className="panel">
              <summary>Top suppliers by ITC discrepancy</summary>
              {stats.topSuppliers.map(([k, v]) => (
                <p key={k}>
                  {k} · {money(v)}
                </p>
              ))}
            </details>
          </div>
          <form className="filters">
            <label>
              Category
              <select name="category" defaultValue={q.category}>
                <option value="">All categories</option>
                {Object.keys(stats.categories).map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <button>Filter</button>
          </form>
          <section className="panel">
            <h2>Invoices and drafts</h2>
            {await Promise.all(
              rows.map(async (r) => {
                const data = r.data as unknown as Result,
                  i = data.books[0] ?? data.portal[0];
                return (
                  <article className="event" key={r.id}>
                    <strong>
                      {i.number} · {i.supplier}
                    </strong>{" "}
                    <Badge value={r.category} />
                    <small>
                      {i.gstin} · {data.method}
                    </small>
                    {r.draft &&
                      (r.messageId ? (
                        <p>
                          Approved ·{" "}
                          <Badge
                            value={(await s.get("Message", r.messageId)).status}
                          />
                        </p>
                      ) : (
                        <>
                          <Form action="draft" label="Save draft">
                            <Hidden id={r.id} />
                            <label>
                              Follow-up draft
                              <textarea name="draft" defaultValue={r.draft} />
                            </label>
                          </Form>
                          <Form
                            compact
                            action="approve"
                            label="Approve and send"
                          >
                            <Hidden name="ids" id={r.id} />
                          </Form>
                        </>
                      ))}
                  </article>
                );
              }),
            )}
            {rows.some((r) => r.draft && !r.messageId) && (
              <Form action="approve" label="Approve selected drafts">
                {rows
                  .filter((r) => r.draft && !r.messageId)
                  .map((r) => (
                    <label key={r.id}>
                      <input type="checkbox" name="ids" value={r.id} />{" "}
                      {(r.data as unknown as Result).category} · {r.draft}
                    </label>
                  ))}
              </Form>
            )}
            <Pager
              base={"/reconciliation/" + run.id}
              query={q}
              page={p}
              more={rows.length === 25}
            />
          </section>
          <Refresh />
        </>
      )}
    </>
  );
}
