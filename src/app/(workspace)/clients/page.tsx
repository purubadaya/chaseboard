import Link from "next/link";
import { Title, session, Pager, pageNo } from "@/components/shared";
import { Form } from "@/components/forms";
export default async function Clients({
  searchParams: q,
}: {
  searchParams: { page?: string };
}) {
  const { s } = await session(),
    p = pageNo(q.page),
    rows = await s.list("Client", {}, p, 25);
  return (
    <>
      <Title
        title="Clients"
        sub="Manage firm contacts and their document conversations."
      />
      <div className="grid2">
        <details className="panel">
          <summary>Add a client</summary>
          <Form action="client" label="Add client">
            {["name", "gstin", "phone"].map((k) => (
              <label key={k}>
                {k === "gstin" ? "GSTIN" : k}
                <input name={k} required />
              </label>
            ))}
            <label>
              Language
              <select name="language">
                <option value="en">English</option>
                <option value="hi">Hindi</option>
              </select>
            </label>
          </Form>
        </details>
        <details className="panel">
          <summary>Import client CSV</summary>
          <p>
            Include name, gstin, phone and language (en or hi). Use
            international phone numbers.
          </p>
          <Form action="import" label="Import clients">
            <label>
              Client CSV
              <input name="file" type="file" accept=".csv" required />
            </label>
          </Form>
        </details>
      </div>
      <section className="panel">
        <table>
          <thead>
            <tr>
              <th>Client</th>
              <th>GSTIN</th>
              <th>Messaging</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                <td>
                  <Link href={"/clients/" + c.id}>{c.name}</Link>
                </td>
                <td>{c.gstin}</td>
                <td>
                  {c.optOut ? "Opted out" : c.active ? "Active" : "Inactive"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p>Add your first client or import a CSV.</p>}
        <Pager base="/clients" page={p} more={rows.length === 25} />
      </section>
    </>
  );
}
