# Batch 02 • Integration and review guide

## Runtime boundaries

The web container is the only host binding. Express owns the workflow and authorizes every read. A separate Node worker drains PostgreSQL deliveries created by transactional triggers. The sandbox is an internal service using an encrypted key-addressed store backed by SQLite in the objects volume. Redis remains the session and rate-limit store. PostgreSQL holds the ledger and delivery state. No public identity, messaging, storage or payment provider is contacted.

The migration runs through the PostgreSQL container using psql with stop-on-error. The migration account owns the schema. The API and worker receive distinct non-owner logins with explicit grants. Keep .env and both volumes safe. Losing ARCHIVE_KEY makes archived evidence unreadable. The old database alone is no longer a full restore point.

## Delivery lifecycle

1. Issue calls the signed identity mock. Only the two synthetic policyholders are recognized.
2. A document insert queues archive work in the same transaction. Existing documents enter this queue once. The worker posts the content under archive plus document ID. The sandbox encrypts the object with AES-256-GCM, a random nonce and its key as associated data. The worker clears the staging text after the signed receipt arrives. Authorized reads verify the original SHA-256 digest. Plaintext may still exist in historic backups and database WAL.
3. Settlement records a local ledger entry and enqueues a payment atomically. The sandbox stores one receipt per payment key. A signed callback must match the ledger amount, claim and reference. An identical replay returns the same acknowledgement. Conflicts fail. Historic Batch 01 payments are never sent. Settled in the portal means posted locally. Reports shows provider confirmations separately.
4. Each new audit event queues email and SMS for the synthetic owner. These are stored sandbox messages. No real notifications leave the stack.
5. Each worker locks one due row with SKIP LOCKED. Each delivery has at most five attempts with exponential delays and two bounded HTTP attempts per cycle. A process exit rolls back the job lock. Stable provider keys avoid duplicate side effects. Admin can requeue failed jobs from Reports. A recovery entry records the actor. A missing service can leave a backlog. Inspect docker compose logs --tail 60 worker sandbox and the Reports page before retrying.

## API examples

Import docs/postman.json into Postman and set the password in a private local variable. Sign in again when changing roles. Keep cookies enabled. Change example IDs and the incident date for the selected record. Set a fixed Idempotency-Key to replay a command. The collection normally generates a new UUID per send. Do not export credentials. docs/openapi.json describes the public HTTP paths. Run python contracts.py --check to compare both files to the shared generator.

Signed POST /api/v1/webhook requires the normal JSON and X-InsureCore headers plus X-Time in epoch milliseconds and X-Sign as lowercase hexadecimal HMAC-SHA256 over timestamp, a dot and the compact JSON.stringify representation of the parsed body in insertion order. The shared signing key is private. The permitted clock difference is under 60 seconds. The Postman callback is an unsigned negative test by default. Integration tests send valid, stale, mutated and duplicate events automatically. Never paste the signing key into the collection.

## Evidence assistant

With the claims account assign an evidence-backed claim and open Review assistant. The API checks assignment, loads the latest three authorized documents, validates their hashes, then sends the text to FastAPI. The local multinomial naive Bayes classifier compares a small synthetic repair and theft vocabulary. Unknown or ambiguous text can yield unclear. Numeric rules flag high losses and possible mismatches. The generated checklist cites the document IDs and rule version. Acknowledge or dismiss to save feedback once. Neither choice changes the claim. A human officer must make a separate decision, and finance handles settlement.

This is a small educational classifier and deterministic tool workflow. It is not a trained insurance risk predictor or a hosted language model. No estimate of real-world accuracy is claimed. Document text is treated as data and cannot invoke a business action.

## Review checks

The automated tests use synthetic records in this project only. They include negative authorization cases, expired and renewable cover, duplicate filings, approval races, ledger replay, notification recovery with the same receipt, evidence access after archival, invalid callbacks and assistant feedback. The recovery fixture marks one newly created test notification as failed and requeues it through the administrator API. It never changes a prior customer delivery.
