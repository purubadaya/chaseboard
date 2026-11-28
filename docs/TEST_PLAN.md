# Test plan and execution record

| Check | Scope | Result on the build host |
| --- | --- | --- |
| Domain and extraction tests | GSTIN checksum, exact/fuzzy/group matching, duplicates, missing invoices, date and tax discrepancies, quiet hours, Hindi promise, extraction confidence and arithmetic | Passed |
| Sample ingestion tests | Shipped CSV and portal JSON, balances, CSV quoting and formula-safe export | Passed |
| Embedded PostgreSQL tests | Execute the actual migration, verify same-firm foreign keys, firm identity, immutable audit rows and WhatsApp ID uniqueness | Passed |
| Performance fixture | Match and summarize 20,000 distinct invoices on each side under 60 seconds | Passed for the in-memory matching stage |
| Compose configuration | Resolve and validate the service configuration | Passed |
| Service integration | Prisma + PostgreSQL, Redis, S3, signed webhook replay, STOP, approval dedupe and mock delivery | Written. Requires the live stack |
| Browser acceptance | Signup/import, inbound photo → received checklist, sample reconciliation → approved outbound message | Written. Requires the live stack and Chromium |
| Full strict TypeScript, lint and production build | Generate the real Prisma client, run ESLint and build Next.js | Unverified. Required packages unavailable offline |

The machine had no running Docker daemon. A direct Next.js startup also failed at the operating system’s loopback listener boundary. Acceptance CI and the commands in the README execute the outstanding checks on a Docker-enabled runner. No end-to-end timing for file upload through result persistence has been measured here.

## Test fixtures

* All client identities and transactions in the seed are synthetic. Full-stack tests create an isolated firm per scenario.
* The sample register has ₹607.50 in books ITC. The sample 2B has ₹720.00. The normalized match accounts for ₹180.00. Expected screening exposure on the books side is ₹427.50.
* The acceptance run during quiet hours verifies queueing. The service test exercises confirmed mock delivery under a controlled daytime clock.
* The migration test uses PostgreSQL compiled to WebAssembly via PGlite and needs no externally running services.

## Release checks

Run the complete acceptance workflow in an empty test deployment. Check at least one approved real template per language, a real media delivery, signature rejection, a billing test-mode callback, delivery receipts, and SMTP. Repeat a bulk run with the firm's largest supported workbook and measure elapsed time from request acceptance to persisted results. Exercise backup restore with the original vault key.

