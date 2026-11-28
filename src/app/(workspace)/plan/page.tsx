import { Title, session } from "@/components/shared";
import { Form } from "@/components/forms";
import { meter } from "@/lib/workflows";
export default async function Plan() {
  const { s, u } = await session(),
    count = await meter(s),
    price = Number(process.env.PRICE_PER_CLIENT ?? 100),
    f = await s.get("Firm", s.firmId),
    cfg = f.settings as Record<string, string>;
  return (
    <>
      <Title
        title="Plan & usage"
        sub="Monthly active clients are counted once per firm."
      />
      <div className="stats">
        <section>
          <small>Active this month</small>
          <strong>{count}</strong>
        </section>
        <section>
          <small>Rate per client</small>
          <strong>₹{price}</strong>
        </section>
        <section>
          <small>Estimated monthly charge</small>
          <strong>₹{(count * price).toLocaleString("en-IN")}</strong>
        </section>
      </div>
      <section className="panel">
        <h2>Subscription</h2>
        <p>
          {cfg.subscriptionStatus ?? "No subscription created"} ·{" "}
          {process.env.BILLING_PROVIDER ?? "mock"} billing
        </p>
        {u.role === "OWNER" && (
          <Form action="subscribe" label="Create or open subscription" />
        )}
      </section>
    </>
  );
}
