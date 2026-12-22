# InsureCore architecture

## Request boundaries

```mermaid
flowchart TD
  Client["Browser via HTTPS"] --> TLS["TLS ingress"]
  TLS --> Web["Nginx and Next.js export"]
  Web --> API["Express API"]
  API --> PG["PostgreSQL"]
  API --> Redis["Redis sessions"]
  API --> Rules["FastAPI rules and classification"]
  API --> Provider["Synthetic provider"]
  PG --> Worker["Delivery worker"]
  Worker --> Provider
  Provider --> Store["Encrypted SQLite objects"]
  Provider -->|Signed confirmation| API
```

Traffic reaches one loopback listener on 18112. There are seven Compose services. The TLS endpoint is external. Redis contains disposable sessions. PostgreSQL and the sandbox objects volume are durable. The API role cannot edit or delete audit rows. The migration owner remains privileged.

## Entity relationships

```mermaid
erDiagram
  PARTIES ||--o{ POLICIES : owns
  PRODUCTS ||--o{ POLICIES : covers
  POLICIES ||--o{ CLAIMS : receives
  CLAIMS ||--o{ DOCUMENTS : supports
  CLAIMS ||--o{ DECISIONS : records
  CLAIMS ||--o{ REVIEWS : advises
  CLAIMS ||--o| PAYMENTS : settles
  PAYMENTS ||--o| CONFIRMATIONS : confirms
  PARTIES ||--o{ AUDIT : acts
  DELIVERIES ||--o{ RECOVERY : retries
```

Deliveries use a polymorphic reference. Archive refers to documents, payment refers to a claim in payments, and email or SMS refers to an audit sequence. Policies store the premium, insured amount, dates, product and rule version. Decisions store the human actor and reason.

## Settlement sequence

```mermaid
sequenceDiagram
  participant F as Finance
  participant A as Express
  participant D as PostgreSQL
  participant W as Worker
  participant S as Sandbox
  F->>A: Settle with UUID
  A->>D: Lock request and claim
  D->>D: Commit payment, event and audit
  A-->>F: Local ledger reference
  W->>D: Lock due delivery
  W->>S: Signed payment with stable key
  S->>A: Signed receipt callback
  A->>D: Match amount and reference
  A-->>S: Confirm or acknowledge replay
  S-->>W: Signed receipt
  W->>D: Mark delivery done
```

A process exit can occur after provider acceptance. Repeating the same provider key returns the same receipt. One approval per claim and one ledger payment per claim are database constraints. A local settlement may still await confirmation.
