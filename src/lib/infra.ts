import { scanUpload } from "./scanner";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHmac,
  timingSafeEqual,
} from "node:crypto";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  CreateBucketCommand,
  HeadBucketCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import Redis from "ioredis";
import { Queue } from "bullmq";
import pino from "pino";
import nodemailer from "nodemailer";
export const log = pino({
  redact: ["phone", "body", "token", "password", "data"],
});
export function env(k: string) {
  const v = process.env[k];
  if (!v) throw Error("Missing configuration: " + k);
  return v;
}
export function seal(bytes: Buffer) {
  const iv = randomBytes(12),
    cipher = createCipheriv(
      "aes-256-gcm",
      Buffer.from(env("VAULT_KEY"), "hex"),
      iv,
    );
  const body = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}
export function unseal(data: Buffer) {
  const c = createDecipheriv(
    "aes-256-gcm",
    Buffer.from(env("VAULT_KEY"), "hex"),
    data.subarray(0, 12),
  );
  c.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([c.update(data.subarray(28)), c.final()]);
}
export function signed(data: Buffer, secret: string, signature: string) {
  const expected = createHmac("sha256", secret).update(data).digest("hex");
  return (
    /^[0-9a-f]{64}$/i.test(signature) &&
    timingSafeEqual(
      Buffer.from(expected),
      Buffer.from(signature.padEnd(64).slice(0, 64), "ascii"),
    )
  );
}
const conn = () =>
  new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
    maxRetriesPerRequest: null,
    lazyConnect: true,
  });
export const redis = conn();
export function queueConnection() {
  const url = new URL(process.env.REDIS_URL ?? "redis://localhost:6379");
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    username: decodeURIComponent(url.username) || undefined,
    password: decodeURIComponent(url.password) || undefined,
    db: Number(url.pathname.slice(1) || 0),
    ...(url.protocol === "rediss:" ? { tls: {} } : {}),
  };
}
let queue: Queue | undefined;
export const jobs = () =>
  (queue ??= new Queue("chaseboard", {
    connection: queueConnection(),
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: "exponential", delay: 3000 },
      removeOnComplete: { age: 86400 },
      removeOnFail: { age: 604800 },
    },
  }));
export async function limited(key: string, n = 60) {
  const v = await redis.eval(
    "local n=redis.call('incr',KEYS[1]);if n==1 then redis.call('expire',KEYS[1],60) end;return n",
    1,
    "limit:" + key,
  );
  return Number(v) > n;
}
export function ip(h: Headers) {
  return process.env.TRUST_PROXY === "true"
    ? (h.get("x-real-ip") ?? "unknown")
    : "shared";
}
const storage = () =>
  new S3Client({
    region: process.env.S3_REGION ?? "us-east-1",
    endpoint: process.env.S3_ENDPOINT,
    forcePathStyle: true,
    credentials: {
      accessKeyId: env("S3_ACCESS_KEY"),
      secretAccessKey: env("S3_SECRET_KEY"),
    },
  });
const bucket = () => process.env.S3_BUCKET ?? "chase-documents";
function localObject(firm: string, key: string) {
  const root = process.env.LOCAL_DOCUMENT_DIR;
  if (!root) return null;
  if (
    ![firm, ...key.split("/")].every((part) =>
      /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(part),
    ) ||
    firm.includes("/")
  )
    throw Error("Invalid object key");
  return join(root, firm, key);
}
let ready = false;
export async function put(firm: string, key: string, data: Buffer) {
  const path = localObject(firm, key);
  if (path) {
    await mkdir(dirname(path), { recursive: true });
    const temp = path + "." + randomBytes(16).toString("hex");
    try {
      await writeFile(temp, seal(data), { flag: "wx", mode: 0o600 });
      await rename(temp, path);
    } finally {
      await rm(temp, { force: true });
    }
    return;
  }
  const s = storage();
  if (!ready) {
    try {
      await s.send(new HeadBucketCommand({ Bucket: bucket() }));
    } catch {
      try {
        await s.send(new CreateBucketCommand({ Bucket: bucket() }));
      } catch (e) {
        await s.send(new HeadBucketCommand({ Bucket: bucket() }));
      }
    }
    ready = true;
  }
  await s.send(
    new PutObjectCommand({
      Bucket: bucket(),
      Key: firm + "/" + key,
      Body: seal(data),
      ServerSideEncryption:
        process.env.S3_SSE === "AES256" ? "AES256" : undefined,
    }),
  );
}
export async function read(firm: string, key: string) {
  const path = localObject(firm, key);
  if (path) return unseal(await readFile(path));
  const obj = await storage().send(
    new GetObjectCommand({ Bucket: bucket(), Key: firm + "/" + key }),
  );
  return unseal(Buffer.from(await obj.Body!.transformToByteArray()));
}
export async function remove(firm: string, key: string) {
  const path = localObject(firm, key);
  if (path) return rm(path, { force: true });
  return storage().send(
    new DeleteObjectCommand({ Bucket: bucket(), Key: firm + "/" + key }),
  );
}
export async function mail(
  to: string,
  subject: string,
  text: string,
  replyTo?: string,
) {
  await nodemailer
    .createTransport(process.env.SMTP_URL ?? "smtp://mail:1025")
    .sendMail({
      from: process.env.MAIL_FROM ?? "workspace@chaseboard.local",
      to,
      replyTo,
      subject,
      text,
    });
}
export async function virusScan(bytes: Buffer) {
  if (process.env.CLAMD_HOST) return scanUpload(bytes, process.env.CLAMD_HOST);
  if (
    process.env.PUBLIC_DEPLOYMENT === "true" ||
    process.env.WA_PROVIDER === "cloud"
  )
    throw Error("Configure the upload scanner first");
}
export async function inspect(data: Buffer) {
  if (!data.length || data.length > 8 * 1024 * 1024)
    throw Error("File must be 1 byte to 8 MiB");
  let mime: string;
  if (data.subarray(0, 5).toString() === "%PDF-") mime = "application/pdf";
  else if (data.subarray(0, 8).toString("hex") === "89504e470d0a1a0a")
    mime = "image/png";
  else if (data.subarray(0, 3).toString("hex") === "ffd8ff")
    mime = "image/jpeg";
  else throw Error("Choose PDF, JPEG or PNG");
  await virusScan(data);
  return mime;
}
