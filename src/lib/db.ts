import { PrismaClient, Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
const cache = globalThis as unknown as { chaseDb?: PrismaClient };
const db = (cache.chaseDb ??= new PrismaClient());
export type Tx = Prisma.TransactionClient;
export type Table = Prisma.ModelName;
type Models = Prisma.TypeMap["model"];
export type Row<T extends Table> = Models[T]["payload"]["scalars"];
const tables = new Set(Object.values(Prisma.ModelName));
function ident(key: string) {
  if (!/^[A-Za-z][A-Za-z0-9]*$/.test(key)) throw Error("Invalid identifier");
  return Prisma.raw('"' + key + '"');
}
function table(t: Table) {
  if (!tables.has(t)) throw Error("Unknown table");
  return ident(t);
}
function val(v: unknown) {
  return typeof v === "object" && v !== null && !(v instanceof Date)
    ? Prisma.sql`${JSON.stringify(v)}::jsonb`
    : Prisma.sql`${v}`;
}
type Fields<T extends Table> = Partial<Row<T>>;
function filters<T extends Table>(fields: Fields<T>) {
  return Prisma.join(
    Object.entries(fields).map(([k, v]) =>
      v === null
        ? Prisma.sql`${ident(k)} IS NULL`
        : Prisma.sql`${ident(k)}=${val(v)}`,
    ),
    " AND ",
  );
}
export function tenant(firmId: string, tx: Tx = db) {
  if (!firmId) throw Error("Firm required");
  const where = <T extends Table>(fields: Fields<T>) =>
    filters({ ...fields, firmId } as Fields<T>);
  async function list<T extends Table>(
    t: T,
    fields: Fields<T> = {},
    page = 1,
    size = 30,
  ) {
    return tx.$queryRaw<
      Row<T>[]
    >`SELECT * FROM ${table(t)} WHERE ${where(fields)} ORDER BY "createdAt" DESC,id LIMIT ${Math.max(1, Math.min(size, 1000))} OFFSET ${(Math.max(1, page) - 1) * size}`;
  }
  async function get<T extends Table>(t: T, id: string) {
    const [row] = await list(t, { id } as Fields<T>);
    if (!row) throw Error("Record unavailable");
    return row;
  }
  async function add<T extends Table>(t: T, fields: Fields<T>) {
    const data = { id: randomUUID(), ...fields, firmId };
    const [row] = await tx.$queryRaw<
      Row<T>[]
    >`INSERT INTO ${table(t)} (${Prisma.join(Object.keys(data).map(ident))}) VALUES (${Prisma.join(Object.values(data).map(val))}) RETURNING *`;
    return row;
  }
  async function update<T extends Exclude<Table, "AuditLog">>(
    t: T,
    id: string,
    fields: Fields<T>,
    expected: Fields<T> = {},
  ) {
    const sets = Object.entries(fields)
      .filter(([k]) => !["id", "firmId", "createdAt"].includes(k))
      .map(([k, v]) => Prisma.sql`${ident(k)}=${val(v)}`);
    return tx.$executeRaw`UPDATE ${table(t)} SET ${Prisma.join(sets)} WHERE ${where({ ...expected, id } as Fields<T>)}`;
  }
  async function lock(key: string) {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${firmId + ":" + key},0))`;
  }
  async function del(t: Exclude<Table, "AuditLog">, id: string) {
    return tx.$executeRaw`DELETE FROM ${table(t)} WHERE ${where({ id } as Fields<typeof t>)}`;
  }
  async function bulkRows(data: Prisma.ReconciliationRowCreateManyInput[]) {
    return tx.reconciliationRow.createMany({
      data: data.map((row) => ({ ...row, firmId })),
    });
  }
  return {
    firmId,
    list,
    get,
    add,
    update,
    del,
    bulkRows,
    lock,
    audit: (actor: string, action: string, entity: string) =>
      add("AuditLog", { actor, action, entity }),
  };
}
export type Store = ReturnType<typeof tenant>;
export const atomic = <T>(id: string, fn: (s: Store) => Promise<T>) =>
  db.$transaction((tx) => fn(tenant(id, tx)), { timeout: 60000 });
// The two discovery operations expose only IDs. All business queries go through tenant().
export const resolveFirm = async (slug: string) =>
  (await db.firm.findUnique({ where: { slug }, select: { id: true } }))?.id;
export const firms = (after?: string) =>
  db.firm.findMany({
    where: after ? { id: { gt: after } } : {},
    orderBy: { id: "asc" },
    take: 100,
    select: { id: true },
  });
export const ping = () => db.$queryRaw`SELECT 1`;
export async function* scan<T extends Table>(
  s: Store,
  t: T,
  f: Fields<T> = {},
) {
  for (let p = 1; ; p++) {
    const rows = await s.list(t, f, p, 500);
    yield* rows;
    if (rows.length < 500) break;
  }
}

export const findClients = (firm: string, query: string) =>
  db.client.findMany({
    where: { firmId: firm, name: { contains: query, mode: "insensitive" } },
    orderBy: { name: "asc" },
    take: 100,
    select: { id: true, name: true },
  });
export function boardPage(
  firm: string,
  q: Record<string, string>,
  page: number,
) {
  const filters = [Prisma.sql`c."firmId"=${firm}`];
  if (q.kind) filters.push(Prisma.sql`c.kind=${q.kind}`);
  if (q.staff) filters.push(Prisma.sql`c."staffId"=${q.staff}`);
  if (q.status)
    filters.push(
      Prisma.sql`EXISTS(SELECT 1 FROM "CycleItem" i WHERE i."firmId"=c."firmId" AND i."cycleId"=c.id AND i.status=${q.status})`,
    );
  return db.$queryRaw<
    (Row<"Cycle"> & { name: string; last: Date | null })[]
  >`SELECT c.*,cl.name,(SELECT MAX(m."sentAt") FROM "Message" m WHERE m."firmId"=c."firmId" AND m."clientId"=cl.id) AS last FROM "Cycle" c JOIN "Client" cl ON cl."firmId"=c."firmId" AND cl.id=c."clientId" WHERE ${Prisma.join(filters, " AND ")} ORDER BY c.due,c.id LIMIT 21 OFFSET ${(page - 1) * 20}`;
}
