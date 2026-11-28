import { Form } from "@/components/forms";
import { Title, session, Hidden, Pager, pageNo } from "@/components/shared";
import { settings } from "@/lib/providers";
export default async function Settings({
  searchParams: q,
}: {
  searchParams: { page?: string };
}) {
  const { s, u } = await session(),
    f = await s.get("Firm", s.firmId),
    cfg = settings.parse(f.settings),
    p = pageNo(q.page),
    team = await s.list("User", {}, p, 25);
  if (u.role !== "OWNER")
    return (
      <Title
        title="Settings"
        sub="Your firm owner manages workspace settings."
      />
    );
  return (
    <>
      <Title title="Firm settings" sub={f.name} />
      <section className="panel">
        <h2>WhatsApp and sending hours</h2>
        <Form action="settings">
          <div className="grid2">
            <label>
              Business name
              <input name="name" defaultValue={cfg.name ?? f.name} required />
            </label>
            <label>
              Firm WhatsApp reply number (+91…)
              <input name="replyNumber" defaultValue={cfg.replyNumber} />
            </label>
            <label>
              Firm reply email
              <input
                type="email"
                name="replyEmail"
                defaultValue={cfg.replyEmail}
              />
            </label>
            <label>
              WhatsApp phone number ID
              <input name="phoneId" defaultValue={cfg.phoneId} />
            </label>
            <label>
              Replace access token
              <input type="password" autoComplete="new-password" name="token" />
            </label>
            <label>
              Quiet hours start (IST)
              <input
                type="number"
                name="quietStart"
                defaultValue={cfg.quietStart}
              />
            </label>
            <label>
              Quiet hours end (IST)
              <input
                type="number"
                name="quietEnd"
                defaultValue={cfg.quietEnd}
              />
            </label>
          </div>
        </Form>
        <small>Webhook path · /api/webhooks/whatsapp/{f.id}</small>
      </section>
      <details className="panel">
        <summary>Reminder schedule</summary>
        {[...(await s.list("ReminderRule")), null].map((r) => (
          <Form
            key={r?.id ?? "new"}
            action="rule"
            label={r ? "Update rule" : "Add rule"}
          >
            {r && <Hidden id={r.id} />}
            <div className="grid3">
              <label>
                Days before due
                <input
                  type="number"
                  name="days"
                  required
                  defaultValue={r?.days}
                />
              </label>
              <label>
                English text
                <input name="body" required defaultValue={r?.body} />
              </label>
              <label>
                Hindi text
                <input name="hindi" required defaultValue={r?.hindi} />
              </label>
            </div>
          </Form>
        ))}
      </details>
      <details className="panel">
        <summary>Checklist templates</summary>
        {await Promise.all(
          (await s.list("ChecklistTemplate")).map(async (t) => (
            <section key={t.id}>
              <h3>{t.kind}</h3>
              {[
                ...(await s.list("ChecklistItem", { templateId: t.id })),
                null,
              ].map((i) => (
                <Form
                  key={i?.id ?? "new"}
                  action="checklist"
                  label={i ? "Update item" : "Add item"}
                >
                  <Hidden name="templateId" id={t.id} />
                  {i && <Hidden id={i.id} />}
                  <div className="grid2">
                    <label>
                      Item label
                      <input name="label" required defaultValue={i?.label} />
                    </label>
                    <label>
                      Classification
                      <select name="docType" defaultValue={i?.docType}>
                        {[
                          "INVOICE",
                          "SALES_INVOICE",
                          "BANK_STATEMENT",
                          "UNKNOWN",
                        ].map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                </Form>
              ))}
            </section>
          )),
        )}
      </details>
      <section className="panel">
        <h2>Team</h2>
        {team.map((v) => (
          <p key={v.id}>
            {v.email} · {v.role.toLowerCase()}
          </p>
        ))}
        <Pager base="/settings" page={p} more={team.length === 25} />
        <Form action="invite" label="Invite staff">
          <label>
            Staff email
            <input name="email" type="email" required />
          </label>
        </Form>
      </section>
    </>
  );
}
