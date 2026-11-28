# Implementation decisions

* Use a single deployment and a shared PostgreSQL schema. Each firm has a unique login slug. The public login tuple is firm slug plus email. Meta callback URLs include a firm ID.
* Timestamps are UTC. Filing periods and reminder days are interpreted in Asia/Kolkata. Staff supply due dates. No filing calendar is inferred.
* Use integer paise when comparing values. Matched ITC is a screening estimate. No row establishes a legal entitlement.
* Demo consent and data are synthetic. Mock transports need no external credentials. A vendor draft travels to the client for forwarding unless a separately verified vendor recipient is implemented.
* Ambiguous external send outcomes require operator review. Automatic retries must never repeat an uncertain external send.
* Full-stack execution requires Docker and package registry access. The build host had neither a running daemon nor cached copies of all dependencies.
