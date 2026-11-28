# Architecture

```mermaid
flowchart TD
 Staff[CA staff browser] --> App[Next.js and Auth.js]
 Meta[WhatsApp Cloud] --> Hook[Signed webhook]
 Hook --> Store[Scoped data access]
 App --> Store
 Store --> PG[(PostgreSQL)]
 App --> S3[(Encrypted object storage)]
 Hook --> S3
 PG --> Worker[BullMQ worker]
 Redis[(Redis job queue)] --> Worker
 Worker --> Store
 Worker --> S3
 Worker --> Provider[WhatsApp provider]
 Worker --> Extractor[Vision extractor]
 Worker --> Email[SMTP]
```

**Application.** Server components resolve the authenticated user and firm on each request. Client components submit same-origin multipart mutations. A single data-access module applies tenant predicates to reads, writes, and report joins. Compound foreign keys enforce same-firm relationships. Firm-slug discovery during login and the scheduler’s firm-ID iterator are the two global directory operations.

**Work dispatch.** The web process persists queued sends, uploaded documents, or a reconciliation manifest before requesting a sweep. BullMQ also ticks once per minute and rediscovers pending work from PostgreSQL. Job payloads contain identifiers. Reconciliation progress, approval state, and chat history survive Redis restarts. The worker reads encrypted inputs, computes results, inserts rows in batches, and completes a run in one database transaction.

**Consent and delivery.** A transaction-scoped advisory lock serializes inbound STOP and outbound sends for each firm/client pair. Dispatch checks consent, outstanding items, snooze, quiet hours, and the service window. The message records a durable claim before external I/O. Uncertain sends require investigation using the provider’s records. The application never automatically resubmits a claimed send. Message-ID uniqueness handles duplicate inbound notifications.

**Document review.** The extractor receives a decrypted document in worker memory. Zod validates the structured response. Only one unambiguous outstanding item can be auto-linked. The original, extracted values, confidence scores, reviewer and status stay associated. Staff approval is required before export or reuse as books.

**Persistence.** PostgreSQL holds business records, encrypted WhatsApp tokens and append-only audit events. S3 holds authenticated AES-256-GCM ciphertext under firm prefixes. Redis holds scheduling state. Preserve the vault key with backups. SMTP delivers invitations and weekly owner digests. The local stack uses Mailpit.

