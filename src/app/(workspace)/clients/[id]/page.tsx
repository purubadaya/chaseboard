import {
  Title,
  session,
  Pager,
  Hidden,
  Badge,
  pageNo,
} from "@/components/shared";
import { Form, Refresh, Mapping } from "@/components/forms";
export default async function Client({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { page?: string };
}) {
  const { s } = await session(),
    c = await s.get("Client", params.id),
    p = pageNo(searchParams.page),
    msgs = await s.list("Message", { clientId: c.id }, p, 25);
  return (
    <>
      <Title title={c.name} sub={c.gstin + " · " + c.language.toUpperCase()} />
      <div className="grid2">
        <section className="panel">
          <h2>Client settings</h2>
          {c.optOut && (
            <Form action="reenable" label="Re-enable WhatsApp">
              <Hidden id={c.id} />
              <p>Confirm the client has renewed consent.</p>
            </Form>
          )}
          <Form
            compact
            action="active"
            label={c.active ? "Deactivate client" : "Activate client"}
          >
            <Hidden id={c.id} />
            <Hidden name="active" id={String(!c.active)} />
          </Form>
        </section>
        <section className="panel">
          <Form action="mapping" label="Save column mapping">
            <Hidden name="clientId" id={c.id} />
            <Mapping initial={c.mapping as Record<string, string>} />
          </Form>
        </section>
      </div>
      <section className="panel">
        <h2>Conversation</h2>
        {!msgs.length && <p>No messages yet.</p>}
        {await Promise.all(
          msgs.map(async (m) => (
            <article className="event" key={m.id}>
              <strong>{m.direction === "IN" ? c.name : "Firm team"}</strong>{" "}
              <Badge value={m.status} />
              <small>
                {m.createdAt.toLocaleString("en-IN", {
                  timeZone: "Asia/Kolkata",
                })}{" "}
                IST
              </small>
              <p>{m.body}</p>
              {m.intent && m.intent !== "OTHER" && (
                <small>Reply intent · {m.intent.toLowerCase()}</small>
              )}
              {(await s.list("Document", { messageId: m.id })).map((d) => (
                <div key={d.id}>
                  {d.status === "DELETED" ? (
                    "Deleted document"
                  ) : (
                    <a href={"/api/download/document?id=" + d.id}>
                      {d.docType} · View document
                    </a>
                  )}
                </div>
              ))}
            </article>
          )),
        )}
        <Pager base={"/clients/" + c.id} page={p} more={msgs.length === 25} />
      </section>
      <Refresh />
    </>
  );
}
