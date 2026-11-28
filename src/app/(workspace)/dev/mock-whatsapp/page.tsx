import { notFound } from "next/navigation";
import { Form, ClientPicker } from "@/components/forms";
import { Title } from "@/components/shared";
export default function Mock() {
  if (process.env.WA_PROVIDER === "cloud") notFound();
  return (
    <>
      <Title
        title="Mock WhatsApp"
        sub="Simulate a client reply or document using the local provider."
      />
      <section className="panel narrow">
        <a download href="/samples/invoice.png">
          Download sample invoice photo
        </a>
        <Form action="simulate" label="Simulate inbound">
          <ClientPicker />
          <label>
            Message
            <textarea name="text" placeholder="Will send tomorrow" />
          </label>
          <label>
            Attachment
            <input
              type="file"
              accept="image/png,image/jpeg,application/pdf"
              name="file"
            />
          </label>
          <label>
            Mock document type
            <select name="hint">
              {["INVOICE", "SALES_INVOICE", "BANK_STATEMENT", "UNKNOWN"].map(
                (v) => (
                  <option key={v}>{v}</option>
                ),
              )}
            </select>
          </label>
        </Form>
      </section>
    </>
  );
}
