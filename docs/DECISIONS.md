# Implementation decisions

* Use a single deployment and a shared PostgreSQL schema. Each firm has a unique login slug. The public login tuple is firm slug plus email. Meta callback URLs include a firm ID.
* Timestamps are UTC. Filing periods and reminder days are interpreted in Asia/Kolkata. Staff supply due dates. No filing calendar is inferred.
* Use integer paise when comparing values. Matched ITC is a screening estimate. No row establishes a legal entitlement.
* Demo consent and data are synthetic. Mock transports need no external credentials. A vendor draft travels to the client for forwarding unless a separately verified vendor recipient is implemented.
* Ambiguous external send outcomes require operator review. Automatic retries must never repeat an uncertain external send.
* Full-stack execution requires Docker and package registry access. The build host had neither a running daemon nor cached copies of all dependencies.

* A client belongs to one firm and has one primary WhatsApp number. The staff member creating a cycle owns it. A document with several plausible open items enters manual review.
* The initial supported portal scope is domestic B2B invoices. Keep other portal sections and adjustments separate. The Excel importer reads a B2B sheet, and the JSON importer rejects mixed nonempty sections. Agreed tax heads and amounts are checked independently of invoice-number similarity.
* Candidate fuzzy numbers allow a single insertion, deletion or substitution. Only an unambiguous, reciprocal candidate within ₹1 and 30 days can match. Group matching uses one supplier and date, a single invoice on one side and several on the other; the workbook records the match method.
* ITC totals use CGST + SGST + IGST. Book-side exposure is books ITC less matched estimated ITC. For supplier ranking, use the remaining ITC difference on amount mismatches, the largest displaced tax head on head mismatches, and full exposure for unpaired, duplicate or period discrepancies.
* Each cycle is unique by client, obligation and period. Repeated bulk creation preserves the original item snapshot. Reminder rules start at T-10, T-7, T-4, T-2 and T-0. Owners can extend the protected quiet interval. Tomorrow means 09:00 IST on the next local calendar date.
* Approved drafts address the client. A vendor follow-up includes forwarding instructions since the supplied client model has no consented vendor phone number.
* Blob keys are opaque. Application-level authenticated encryption covers MinIO as well as hosted S3. Optional server-side encryption adds storage-managed protection.
* Billing uses a fixed per-client monthly plan. ChaseBoard records a distinct client once per billing month, estimates charges and creates an initial subscription quantity. The adapter records signed subscription lifecycle events. Subscription quantity changes require billing operations.
* The mock extractor uses the simulator's explicit document type and synthetic fields. Cloud extraction obtains classifications from file content. Verify live providers and replace the virus-scan hook before accepting production documents.
