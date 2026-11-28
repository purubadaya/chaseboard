import { Title, session, Hidden, Warn } from "@/components/shared";
import { Form, ReviewFields } from "@/components/forms";
import { scan } from "@/lib/db";
export default async function Detail({ params }: { params: { id: string } }) {
  const { s } = await session(),
    e = await s.get("Extraction", params.id),
    d = await s.get("Document", e.documentId),
    c = await s.get("Client", d.clientId),
    choices = [];
  for await (const cy of scan(s, "Cycle", { clientId: c.id }))
    for (const i of await s.list("CycleItem", { cycleId: cy.id }))
      choices.push({
        id: i.id,
        name: cy.kind + " · " + cy.period + " · " + i.label,
      });
  return (
    <>
      <Title title="Review document" sub={c.name + " · " + d.docType} />
      <Warn />
      <div className="grid2 review">
        <section className="panel">
          <h2>Original</h2>
          <iframe
            title="Original document"
            src={"/api/download/document?id=" + d.id}
          />
          <a
            target="_blank"
            rel="noreferrer"
            href={"/api/download/document?id=" + d.id}
          >
            Open original
          </a>
        </section>
        <section className="panel">
          <h2>Extracted fields</h2>
          {Array.isArray(e.flags) &&
            e.flags.map((v, i) => (
              <p className="warning" key={i}>
                {String(v)}
              </p>
            ))}
          <Form action="review" label="Save review">
            <Hidden id={e.id} />
            <ReviewFields
              initial={JSON.stringify(e.data)}
              threshold={Number(process.env.CONFIDENCE_THRESHOLD ?? 0.85)}
            />
            <label>
              Checklist item
              <select name="itemId" defaultValue={d.itemId ?? ""}>
                <option value="">Unlinked</option>
                {choices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </label>
            <fieldset>
              <legend>Review decision</legend>
              <label>
                <input type="radio" name="decision" value="APPROVED" required />{" "}
                Approve
              </label>
              <label>
                <input type="radio" name="decision" value="REJECTED" /> Reject
              </label>
            </fieldset>
          </Form>
        </section>
      </div>
      <details className="panel">
        <summary>Delete document</summary>
        <Form action="delete" label="Permanently delete document">
          <Hidden id={d.id} />
          <label>
            <input required type="checkbox" /> Confirm deletion of the original
            and extraction
          </label>
        </Form>
      </details>
    </>
  );
}
