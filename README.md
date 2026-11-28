# ChaseBoard

A WhatsApp-first document collection and purchase reconciliation workspace for Indian CA firms. Clients reply on WhatsApp. Owners and staff use the web app.

## Start locally

On macOS, open Docker Desktop and double-click **Start-ChaseBoard.command** in the extracted folder. It starts in its own directory, waits for healthy services and seeds the demo. Local documents use a shared encrypted Docker volume. Existing MinIO deployments can retain their object store by setting LOCAL_DOCUMENT_DIR to an empty value and enabling the minio Compose profile. Hosted S3 deployments omit LOCAL_DOCUMENT_DIR.


Install Docker with Compose v2.24 or later and Node.js 22 with npm. Run these commands in the repository root. The first image build requires internet access for packages and container images.

```sh
docker compose up --build -d --wait
npm run seed
```

Open [ChaseBoard](http://localhost:3000). Sign in with firm slug `aravali-ca`, email `owner@aravali.example`, and the random password printed by the first seed. To select the initial password yourself, set `DEMO_PASSWORD` in a local `.env` before the first start. A repeated seed preserves the existing password and client records. The seed uses the container’s dependencies, so host-side npm installation is optional for the demo. Initial build time depends on registry access.

The Compose stack runs the app, worker, PostgreSQL, Redis, encrypted document storage and a [local email inbox](http://localhost:8025). It creates local secrets on the first boot. `docker compose stop` preserves data. Health is available at [the readiness endpoint](http://localhost:3000/api/health).

## Run the local demo

1. Open **Chase board**. The seed creates 25 clients with GSTR-3B cycles. Pink City Textiles already has a sample invoice. For a fresh cycle, choose **Create cycles**, select a client, compliance type, period and due date. If multiple outstanding cycles request the same document type, staff choose the correct item during review.
2. Open **Mock WhatsApp**, choose **Aravali Paper Traders**, download the supplied sample photo and upload it as an INVOICE. Select **Simulate inbound**. On the board its purchase-invoice item changes to **received**. The client thread shows the attachment. Try “कल भेज दूंगा” to pause reminders until tomorrow at 09:00 IST, or STOP to opt out.
3. Open **Document review**, compare the original and fields, resolve any flags, choose **Approve**, and save. **Reports** exports approved values as CSV or Excel.
4. Open **Reconciliation** and download the two sample files. Choose the client and upload `public/samples/gstr-2b.json` and `public/samples/purchase-register.csv`. To use nonstandard books headers, open the client’s **Purchase register column mapping**, enter the source column labels, and save. The worker reads the encrypted inputs and publishes progress.
5. Review totals, categories and drafts. Edit and save the wording before selecting **Approve and send**. The mock send appears in the client conversation. During 21:00–09:00 IST it remains queued until sending opens. **Export Excel** produces five worksheets.
6. Use **Settings** for checklist templates, English/Hindi reminder text, a wider quiet period, the business name, WhatsApp credentials, and staff invitations. Invitation email appears in Mailpit locally. **Plan & usage** shows the deduplicated monthly count and estimated charge.

### Supported files and accounting scope

Client CSV headers are `name,gstin,phone,language`. Use E.164 phone numbers and `en` or `hi`. The importer reports each invalid or duplicate row and retains successful rows. Upload PDF, JPEG or PNG for extraction (8 MiB maximum). Reconciliation accepts 16 MiB per source and up to 50,000 invoices per side, with a 96 MiB expanded XLSX limit.

The portal adapter processes domestic B2B invoice records at `data.docdata.b2b[].inv[]` or `docdata.b2b[].inv[]`, a normalized JSON invoice array, or a B2B Excel worksheet. Credit/debit notes, import tables, ISD and amendment adjustments require separate analysis. Bills in the purchase register use these fields:

```text
gstin,supplier,number,date,taxable,cgst,sgst,igst
```

Use ISO dates or DD-MM-YYYY. Reconciliation uses integer paise and a ₹1 tolerance. Exact-key matches with tax discrepancies or period changes remain visible. Ambiguous fuzzy pairings remain unpaired. One-to-many and many-to-one matches require a common supplier and invoice date and agreeing aggregate tax heads. The matched and at-risk figures are review estimates. Source documents and filing decisions remain with the CA.

## Configure live providers

All application variables are documented in [.env.example](.env.example). Compose supplies internal service addresses and generates its local credentials. For hosted deployments, configure the variables in your platform’s secret manager. Use HTTPS and a stable `NEXTAUTH_URL`.

### WhatsApp Cloud API

1. In the Meta developer app, configure WhatsApp Business, the business phone number, a suitable access token, and the app secret. Set `WA_PROVIDER=cloud`, `WA_APP_SECRET`, `WA_VERIFY_TOKEN` and a supported `WA_GRAPH_VERSION` on the app and worker. In **Settings**, enter the firm’s phone-number ID, business display name and access token.
2. Use the HTTPS callback `https://YOUR-HOST/api/webhooks/whatsapp/FIRM_ID`. Copy the path from **Settings**. Enter the same verification token in Meta. Subscribe to the **messages** webhook field. The callback checks the raw-body HMAC, business phone-number ID, and sender within the firm.
3. Submit the utility template **chaseboard_update**, once per locale, using the exact bodies below. Fill sample variables with the firm name and a representative outstanding-document request. Meta decides approval. Free-form text is used for an open 24-hour customer service window. Outside it the worker sends this template only.

| Locale | Exact template body |
| --- | --- |
| en_US | Document update from {{1}}: {{2}}. Reply here with your documents or questions. |
| hi | दस्तावेज़ सूचना। {{1}} की ओर से अनुरोध: {{2}}। कृपया इसी चैट में उत्तर दें। |

Review `UNCERTAIN` or stale `SENDING` entries against Meta delivery records before taking manual action. New message IDs and consent controls prevent routine retries from resending a claimed delivery. For multiple firms sharing one Meta app, configure per-account webhook callback overrides or use distinct app subscriptions for the firm-specific paths.

### Extraction, billing and email

* Set `EXTRACTOR=openai`, `OPENAI_API_KEY` and a vision/PDF-capable Responses API model in `OPENAI_MODEL`. The worker supplies the original file to this provider. Set `CONFIDENCE_THRESHOLD` to tune review highlighting.
* Set `BILLING_PROVIDER=razorpay` and configure the Razorpay key ID, secret, webhook secret and a monthly per-client plan ID. Match the Razorpay plan price to `PRICE_PER_CLIENT`. Callback path: `/api/webhooks/billing`. **Create or open subscription** uses the current count as the initial quantity. The page estimates current-month usage separately. Quantity changes on an existing live subscription require billing operations.
* Set `SMTP_URL` and `MAIL_FROM` for the owner digest and team invitations. Weekly digests run on Monday at 09:00 IST. Time saved is estimated from classified documents × 3 minutes and sent reminders × 1 minute.

## Verify

```sh
docker compose config --quiet
docker compose exec -T app sh scripts/entry.sh npm run typecheck
docker compose exec -T app sh scripts/entry.sh npm run lint
docker compose exec -T app sh scripts/entry.sh npm test
docker compose exec -T app sh scripts/entry.sh npm run integration
npm install
npx playwright install chromium
npm run e2e
```

Use disposable data for integration and browser tests. The CI workflow runs the same acceptance sequence. See [test status](docs/TEST_PLAN.md) for the checks actually executed in the build workspace.

## Deploy

**Single VPS.** Build the Compose project, persist all named volumes, and terminate HTTPS at a reverse proxy forwarding to 127.0.0.1:3000. Set the public origin, SMTP and provider variables before starting. Configure the proxy to allow at most 34 MiB request bodies and overwrite `X-Real-IP` before enabling `TRUST_PROXY`. Keep database, Redis, object storage and the Mailpit inbox private. Replace Mailpit with production SMTP. Schedule encrypted database, document and vault-key backups, and test restoring all three together.

**Railway or Render.** Deploy the Dockerfile as two services from the same revision. Run `npx prisma migrate deploy` as a predeploy step with schema-owner credentials. Start the web service with `npm start -- -p "$PORT"` and the worker with `npm run worker`. Use managed PostgreSQL, persistent Redis with no eviction, and a private S3 bucket. Provide the same `VAULT_KEY`, object storage settings and provider secrets to both services. Use a runtime PostgreSQL role with ordinary data access and restrict audit-log privileges to INSERT and SELECT. Set `S3_SSE=AES256` for storage configured to support it.

The mock WhatsApp, billing and extraction adapters are intentional. The antivirus interface is a no-op hook awaiting a scanning service. The Docker build, full strict typecheck, ESLint, service integrations and browser tests need a successful run on a networked Docker host before a production rollout.

## Repository

| Path | Contents |
| --- | --- |
| `src/app` | Next.js App Router workspace, authentication, webhooks, exports and health |
| `src/components` | Accessible forms, progress refresh, field editor and UI button |
| `src/lib` | Scoped data access, accounting rules, extraction, providers and workflows |
| `src/worker.ts` | Scheduling, queued work, digest and usage collection |
| `prisma` | Tenant schema, SQL migration and audit guard |
| `public/samples` | Synthetic invoice PNG/PDF, portal JSON and purchase register |
| `scripts`, `tests`, `docs` | Seed, checks, architecture and decisions |


## Publish the complete app on a domain

On a Docker-enabled Linux VPS, point a domain's A record at its public IP. Set an AAAA record only if the server accepts IPv6. Allow incoming TCP ports 80 and 443. Extract this repository, then run the following from its root, replacing the example hostname with yours.

```sh
export PUBLIC_DOMAIN=chase.your-domain.in
docker compose -f docker-compose.yml -f compose.public.yml up --build -d --wait
curl --fail "https://$PUBLIC_DOMAIN/api/health"
```

Caddy obtains and renews the HTTPS certificate. The web app uses that origin for sign-in, invitation links and authenticated actions. Open the domain and create your firm. Preserve the named volumes when updating. For subsequent deployments keep PUBLIC_DOMAIN in the repository's untracked .env file. To enable real WhatsApp, outbound email, extraction or billing, use the provider setup above. Mock mode is suitable for evaluating the workflow with synthetic documents. Before handling client data, complete the release checks and connect an upload scanner.

### Client email and live upload screening

See [the pilot guide](docs/PILOT.md) for verified client preferences, WhatsApp links in reminder emails, SMTP setup, live upload scanning, backup restoration and retention. The public Compose overlay now provides ClamAV. Hosted installations using another deployment method must set PUBLIC_DEPLOYMENT=true and CLAMD_HOST to their private scanner host. This replaces the previous no-op scanner for live use.
