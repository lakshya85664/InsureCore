# Investigation runbook

Use synthetic records. Match the X-Request-Id header to docker compose logs --tail 100 api. Inspect status with docker compose ps. Save redacted timestamps, claim ID, observed result and regression output in the associated issue. Never paste credentials or evidence bodies. These are controlled exercises, not a history of real customer incidents.

| Symptom | Reproduce and diagnose | Control and regression |
|---|---|---|
| Duplicate settlement | Submit concurrent requests using the same key, then a different key. Check payments and confirmations grouped by claim. Distinguish retried delivery from duplicate ledger posting. | Lock the claim and request, enforce the payment primary key, replay the original receipt. api.test.mjs verifies one amount and callback replay. Do not insert a compensating payment automatically. |
| Incorrect premium | Recalculate Plus with 500000 at 0.025. Expected 12500.00. Compare plan, rule version, currency units and effective dates. | Compare Decimal outputs and test boundaries in analytics/test_main.py. Quarantine suspect quotes and request independent review before changing rules. |
| Missing evidence | Attempt assignment before upload. Expect 409. Inspect delivery status and digest. A cleared content column can mean successful archival. | Upload a synthetic file, verify read after archival. Requeue only failed jobs. Restore the matching objects snapshot and key in isolation if the store is lost. |
| Unauthorized document access | Read Maya's document as Arun and finance. Expect 404 and 403 respectively. Check role and ownership predicates. | Deny before fetching the encrypted object. Revoke affected sessions and rerun both checks after changes. |
| Failed claim workflow | Stop only analytics during the drill and inspect readiness. Identify timeout, validation or queue failure using request status. | Expect 503 on outage and 200 after restart. Invalid dates stay 422. Preserve the request UUID when retrying a write. Run the admin recovery test to verify a stable receipt. |

## Observed implementation issues

The initial Windows backup check failed when a buffered file was reused as input. The exact OS-level cause was not established. The replacement runs pg_restore -l inside PostgreSQL and checks the copied file digest. A subsequent Docker Hub DNS failure interrupted a redundant build. Local drills now use existing images with pull disabled. Fresh CI still builds from source.

The schema grants initially exposed a recovery query that requested a column it could not read. Removing the unnecessary RETURNING resolved that failure. Playwright uses a dedicated feedback test ID to distinguish application status from the Next.js accessibility announcer.
