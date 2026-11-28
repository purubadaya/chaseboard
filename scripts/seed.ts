import { readFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { signup, addClient } from "../src/lib/accounts";
import { resolveFirm, tenant, atomic } from "../src/lib/db";
import { checkDigit } from "../src/lib/tax";
import { cycle, inbound, processDocument } from "../src/lib/workflows";
import { DAY, localDay } from "../src/lib/chase";
import { jobs, redis } from "../src/lib/infra";
async function main() {
  const slug = "aravali-ca",
    email = "owner@aravali.example";
  let firm = await resolveFirm(slug);
  if (!firm) {
    const password =
      process.env.DEMO_PASSWORD || randomBytes(16).toString("base64url");
    await signup({ slug, email, password, name: "Aravali & Co." });
    firm = await resolveFirm(slug);
    console.info(
      "Demo firm:",
      slug,
      "Owner:",
      email,
      "Initial password:",
      password,
    );
  }
  if (!firm) throw Error("Missing firm");
  const s = tenant(firm),
    [owner] = await s.list("User", { email });
  const names = [
    "Aravali Paper Traders",
    "Pink City Textiles",
    "Marwar Stationery",
    "Amber Exports",
    "Sanganer Printworks",
    "Ajmer Metalworks",
    "Neemrana Components",
    "Kota Book Depot",
    "Udaipur Ceramics",
    "Jodhpur Hardware",
    "Jaipur Homewares",
    "Sikar Packaging",
    "Dausa Agri Supply",
    "Bikaner Mills",
    "Mewar Electricals",
    "Pushkar Crafts",
    "Alwar Polymers",
    "Bundi Fasteners",
    "Barmer Looms",
    "Churu Tools",
    "Tonk Foods",
    "Beawar Stone",
    "Jhalawar Seeds",
    "Dholpur Glass",
    "Nagaur Wholesale",
  ];
  const due = localDay(Date.now() + 7 * DAY),
    period = due.slice(0, 7);
  for (const [n, name] of names.entries()) {
    const base = "08ABCDE" + String(1000 + n) + "F1Z",
      gstin = base + checkDigit(base);
    let [c] = await s.list("Client", { gstin });
    if (!c)
      c = await addClient(s, {
        name,
        gstin,
        phone: "+9190000" + String(10000 + n),
        language: n % 4 === 2 ? "hi" : "en",
      });
    await cycle(firm, owner.id, {
      clients: [c.id],
      kind: "GSTR-3B",
      period,
      due,
    });
  }
  const [c] = await s.list("Client", { name: names[1] });
  if (!(await s.list("Message", { waId: "demo-invoice-1" })).length) {
    await inbound(firm, {
      id: "demo-invoice-1",
      phone: c.phone,
      text: "October purchase invoice attached.",
      media: await readFile("public/samples/invoice.png"),
      hint: "INVOICE",
    });
  }
  const [msg] = await s.list("Message", { waId: "demo-invoice-1" }),
    [doc] = await s.list("Document", { messageId: msg.id });
  if (doc.status === "PROCESSING") await processDocument(firm, doc.id);
  await atomic(firm, async (tx) => {
    if (!(await tx.list("AuditLog", { action: "SEED" })).length)
      await tx.audit(owner.id, "SEED", "demo-fixtures");
  });
  console.info(
    "Demo ready at /board. Sample files: /samples/purchase-register.csv, /samples/gstr-2b.json, /samples/invoice.png",
  );
  await jobs().close();
  await redis.quit();
}
main()
  .then(() => process.exit(0))
  .catch(() => {
    console.error(
      "Seed failed. Verify database, object storage, Redis and the app environment.",
    );
    process.exit(1);
  });
