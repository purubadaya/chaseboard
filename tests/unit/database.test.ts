import { beforeAll, afterAll, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
const db = new PGlite();
beforeAll(async () => {
  await db.exec(
    await readFile(
      "prisma/migrations/20261128000000_initial/migration.sql",
      "utf8",
    ),
  );
  for (const id of ["a", "b"])
    await db.query(
      'INSERT INTO "Firm"(id,"firmId",slug,name) VALUES ($1,$1,$1,$1)',
      [id],
    );
  await db.exec(
    `INSERT INTO "Client"(id,"firmId",name,gstin,pan,phone) VALUES ('client-a','a','Aravali','synthetic','synthetic','synthetic')`,
  );
}, 30000);
afterAll(() => db.close());
it("applies the actual migration and prevents cross-firm foreign keys", async () => {
  await expect(
    db.exec(
      `INSERT INTO "Message"(id,"firmId","clientId",key,body,direction,status) VALUES ('m','b','client-a','key','sample','OUT','QUEUED')`,
    ),
  ).rejects.toThrow(/foreign key/i);
});
it("keeps root identity consistent", async () => {
  await expect(
    db.exec(
      `INSERT INTO "Firm"(id,"firmId",slug,name) VALUES ('c','d','third','third')`,
    ),
  ).rejects.toThrow(/firm_identity/);
});
it("rejects audit modifications and truncation", async () => {
  await db.exec(
    `INSERT INTO "AuditLog"(id,"firmId",actor,action,entity) VALUES ('e','a','staff','SEND','msg')`,
  );
  for (const command of [
    "UPDATE \"AuditLog\" SET action='other'",
    'DELETE FROM "AuditLog"',
    'TRUNCATE "AuditLog"',
  ])
    await expect(db.exec(command)).rejects.toThrow(/Immutable audit log/);
});
it("deduplicates provider message IDs within their firm", async () => {
  const insert = (id: string) =>
    db.query(
      `INSERT INTO "Message"(id,"firmId","clientId",key,body,direction,status,"waId") VALUES ($1,'a','client-a',$1,'sample','IN','RECEIVED','wamid.test')`,
      [id],
    );
  await insert("m1");
  await expect(insert("m2")).rejects.toThrow(/unique/i);
});
