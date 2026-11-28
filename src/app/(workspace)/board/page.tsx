import Link from "next/link";
import { boardPage } from "@/lib/db";
import { DAY, dayStart, localDay } from "@/lib/chase";
import { Form, ClientPicker, Refresh } from "@/components/forms";
import {
  Title,
  session,
  Pager,
  Badge,
  Hidden,
  kinds,
  pageNo,
} from "@/components/shared";
export default async function Board({
  searchParams: q,
}: {
  searchParams: Record<string, string>;
}) {
  const { s } = await session(),
    page = pageNo(q.page),
    rows = await boardPage(s.firmId, q, page),
    staff = await s.list("User", {}, 1, 1000);
  return (
    <>
      <Title
        title="Chase board"
        sub="Track monthly checklists and follow up on outstanding documents."
      />
      <details className="panel">
        <summary>Create cycles</summary>
        <Form action="cycle" label="Create cycles">
          <ClientPicker multi name="clients" />
          <div className="grid3">
            <label>
              Compliance
              <select name="kind">
                {kinds.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <label>
              Period
              <input required type="month" name="period" />
            </label>
            <label>
              Due date
              <input required type="date" name="due" />
            </label>
          </div>
        </Form>
      </details>
      <form className="filters">
        <label>
          Compliance
          <select name="kind" defaultValue={q.kind}>
            <option value="">All types</option>
            {kinds.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <label>
          Staff
          <select name="staff" defaultValue={q.staff}>
            <option value="">All staff</option>
            {staff.map((u) => (
              <option key={u.id} value={u.id}>
                {u.email}
              </option>
            ))}
          </select>
        </label>
        <label>
          Item status
          <select name="status" defaultValue={q.status}>
            <option value="">All statuses</option>
            {["PENDING", "REQUESTED", "RECEIVED", "REVIEWED", "REJECTED"].map(
              (k) => (
                <option key={k}>{k}</option>
              ),
            )}
          </select>
        </label>
        <button>Apply filters</button>
      </form>
      <section className="panel">
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                {[
                  "Client / cycle",
                  "Due",
                  "Checklist",
                  "Last contact",
                  "Actions",
                ].map((v) => (
                  <th key={v}>{v}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {await Promise.all(
                rows.slice(0, 20).map(async (cy) => {
                  const items = await s.list("CycleItem", { cycleId: cy.id }),
                    days = Math.round(
                      (cy.due.getTime() - dayStart(Date.now())) / DAY,
                    );
                  return (
                    <tr key={cy.id}>
                      <td>
                        <Link href={"/clients/" + cy.clientId}>{cy.name}</Link>
                        <small>
                          {cy.kind} · {cy.period}
                        </small>
                      </td>
                      <td>
                        {localDay(cy.due.getTime())}
                        <small>
                          {days < 0
                            ? -days + " days overdue"
                            : days === 0
                              ? "Due today"
                              : days + " days left"}
                        </small>
                      </td>
                      <td>
                        {items.map((i) => (
                          <div className="item" key={i.id}>
                            {i.label} <Badge value={i.status} />
                            {["PENDING", "REQUESTED", "REJECTED"].includes(
                              i.status,
                            ) && (
                              <Form
                                compact
                                action="received"
                                label="Mark received"
                              >
                                <Hidden id={i.id} />
                              </Form>
                            )}
                          </div>
                        ))}
                      </td>
                      <td>
                        {cy.last ? localDay(cy.last.getTime()) : "No contact"}
                      </td>
                      <td>
                        <Form compact action="remind" label="Send reminder">
                          <Hidden id={cy.id} />
                        </Form>
                        <details>
                          <summary>Snooze</summary>
                          <Form action="snooze" label="Set date">
                            <Hidden id={cy.id} />
                            <label>
                              Resume date
                              <input type="date" name="until" required />
                            </label>
                          </Form>
                        </details>
                        <Link href={"/clients/" + cy.clientId}>
                          Open thread
                        </Link>
                      </td>
                    </tr>
                  );
                }),
              )}
            </tbody>
          </table>
        </div>
        {!rows.length && (
          <p>No cycles match. Create a cycle or change your filters.</p>
        )}
        <Pager base="/board" query={q} page={page} more={rows.length > 20} />
      </section>
      <Refresh />
    </>
  );
}
