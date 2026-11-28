import { randomUUID, randomBytes, createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { atomic, resolveFirm, tenant, type Store } from "./db";
import { validGSTIN } from "./tax";
import { localDay } from "./chase";
import { mail } from "./infra";
export const kind = z.enum(["GSTR-1", "GSTR-3B", "TDS"]);
export const clientInput = z.object({
  name: z.string().trim().min(1).max(120),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .refine(validGSTIN, "Invalid GSTIN checksum or format"),
  phone: z.string().regex(/^\+[1-9]\d{7,14}$/, "Use E.164 format"),
  language: z.enum(["en", "hi"]).default("en"),
});
export const credentials = z.object({
  slug: z.string().regex(/^[a-z0-9-]{2,60}$/),
  email: z.string().email().toLowerCase(),
  password: z.string().min(10).max(72),
});
export const hashToken = (s: string) =>
  createHash("sha256").update(s).digest("hex");
export async function defaults(s: Store) {
  for (const k of kind.options) {
    const t = await s.add("ChecklistTemplate", { kind: k });
    for (const [label, docType] of k === "GSTR-1"
      ? [["Sales invoices", "SALES_INVOICE"]]
      : k === "TDS"
        ? [["Bank statement", "BANK_STATEMENT"]]
        : [
            ["Purchase invoices", "INVOICE"],
            ["Bank statement", "BANK_STATEMENT"],
          ])
      await s.add("ChecklistItem", { templateId: t.id, label, docType });
  }
  for (const [days, body, hindi] of [
    [10, "Please share", "कृपया साझा करें"],
    [7, "A gentle reminder to share", "सौम्य अनुस्मारक, कृपया साझा करें"],
    [4, "Please prioritise", "कृपया प्राथमिकता दें"],
    [2, "Due soon, please send", "समय निकट है, कृपया भेजें"],
    [0, "Due today, urgently share", "आज अंतिम तिथि है, तुरंत साझा करें"],
  ] as const)
    await s.add("ReminderRule", { days, body, hindi });
}
export async function signup(input: unknown) {
  const a = credentials
      .extend({ name: z.string().trim().min(2).max(100) })
      .parse(input),
    id = randomUUID(),
    password = await bcrypt.hash(a.password, 12);
  return atomic(id, async (s) => {
    await s.add("Firm", { id, name: a.name, slug: a.slug });
    const u = await s.add("User", { email: a.email, password, role: "OWNER" });
    await defaults(s);
    return u.id;
  });
}
export async function login(raw: unknown) {
  const r = credentials.safeParse(raw);
  if (!r.success) return null;
  const a = r.data,
    id = await resolveFirm(a.slug);
  if (!id) return null;
  const [u] = await tenant(id).list("User", { email: a.email });
  return u && (await bcrypt.compare(a.password, u.password))
    ? { id: u.id, email: u.email, firmId: id, role: u.role }
    : null;
}
export async function invite(s: Store, email: string) {
  const token = randomBytes(32).toString("hex");
  await s.add("Invite", {
    email: z.string().email().parse(email).toLowerCase(),
    token: hashToken(token),
    expires: new Date(Date.now() + 86400000),
  });
  await mail(
    email,
    "Join your ChaseBoard firm",
    process.env.NEXTAUTH_URL + "/join?firm=" + s.firmId + "&token=" + token,
  );
}
export async function join(firm: string, token: string, pw: string) {
  const password = await bcrypt.hash(credentials.shape.password.parse(pw), 12);
  await atomic(firm, async (s) => {
    await s.lock(token);
    const [i] = await s.list("Invite", {
      token: hashToken(token),
      used: false,
    });
    if (!i || i.expires < new Date()) throw Error("Invitation expired");
    await s.add("User", { email: i.email, password, role: "STAFF" });
    await s.update("Invite", i.id, { used: true });
  });
}
export async function addClient(s: Store, raw: unknown) {
  const c = clientInput.parse(raw);
  return atomic(s.firmId, async (tx) => {
    const client = await tx.add("Client", { ...c, pan: c.gstin.slice(2, 12) });
    await tx.add("UsageMeter", {
      clientId: client.id,
      period: localDay(Date.now()).slice(0, 7),
    });
    return client;
  });
}
