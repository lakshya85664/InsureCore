# InsureCore • Project 12

InsureCore implements a synthetic motor insurance workflow. Use invented people, text evidence and loss values only. The payment ledger and all provider interactions are synthetic. See [integration notes](docs/integrations.md) for delivery, recovery, API and assistant details.

## Batch 03 for an existing installation

After BATCH 02 PASS run the following from Windows CMD. Keep the verified images and all existing data. No network pull is required for this drill. A brief interruption to this project is intentional.

```cmd
cd /d E:\Tayana_Major_Projects\InsureCore
call batch03.cmd
type evidence\batch03\summary.txt
docker compose ps
```

The runner snapshots both data stores, validates a separate restore, captures metrics and query plans, and tests FastAPI outage recovery. It never drops the live database. Keys, plaintext legacy backups and encrypted files must stay private. Store separate offline copies of the keys. Never use down -v. To rerun integration checks with unchanged source and already built images use python verify.py --cached. Fresh builds in CI always build from source.

- [Architecture, ER diagram and settlement sequence](docs/architecture.md)
- [Operations, deployment, recovery and release checks](docs/operations.md)
- [Five incident investigations](docs/incidents.md)
- [Sandbox and AI review details](docs/integrations.md)
- [OpenAPI contract](docs/openapi.json) and [Postman collection](docs/postman.json)

## Fresh installation or Batch 02 upgrade

The runner retains all existing account passwords, adds four private keys to .env, applies the new schema and reuses unchanged dependency layers. Never replace .env with the example. Avoid writing data during migration. The original evidence/batch01 folder is left intact. Do not delete the objects volume. For an existing deployment keep an offline copy of .env and include both the records and objects volumes in backup planning.

Open Reports as admin for risk indicators, signed payment confirmations and retry status. The claims account can generate an advisory checklist after assigning a claim. Assign and review remain separate steps.

## Windows setup

Use Docker Desktop running Linux containers, Python 3.13, Node 24 and npm 11. For an upgrade extract over the verified InsureCore folder. Keep .env, both volumes and prior evidence. A new installation also works. Run these commands in CMD.

```cmd
cd /d E:\Tayana_Major_Projects\InsureCore
call batch02.cmd
type evidence\batch02\summary.txt
python verify.py --accounts
```

The runner creates a private .env once. Keep it outside version control and recordings. Generated credentials are different for each account and installation. Open http://127.0.0.1:18112 in a local browser. Sessions expire after 30 minutes. Sign out between roles. For a restart use `docker compose -p insurecore12 up -d --wait --no-build`. Stop this stack with `docker compose -p insurecore12 stop`. The only published port is loopback 18112. No global cleanup, volume removal or database reset occurs. Each integration run adds synthetic records.

## Walkthrough

1. Sign in as maya and select New quote. Plus for ₹5,00,000 costs ₹12,500. Record the policy number. An agent may quote for maya or arun.
2. As underwriter, issue the quoted policy. Renewal extends the end date by 365 days within the final 30 days of cover. A new issue cannot immediately renew.
3. As maya, endorse the nominee, then file a collision dated today in UTC for ₹45,000. Select Upload and choose sample.txt. Each policy permits one event per cause and UTC day. This conservative educational rule may merge distinct accidents.
4. As claims, inspect the document and assign the claim. Assignment requires evidence. Decline with a reason. As maya appeal, then as claims assign again and approve. The assigned reviewer alone can decide.
5. As finance, settle the approved claim. The ledger records ₹44,000. A second settlement with a fresh key returns 409. The original key and payload replay the original reference. As admin inspect Reports. The report counts synthetic losses of ₹5 lakh or more for review. No risk signal grants approval.
6. As arun check that Maya's data is absent. Search filters only the displayed page. Counts in Overview use the current page. Reports aggregate all claims.

## Architecture and rules

Next.js App Router statically exports React, Tailwind and TanStack Query to Nginx. Nginx forwards same-origin /api/ requests to Express. Redis holds opaque sessions and login counters. PostgreSQL owns business state. Express uses parameterized node-postgres queries for explicit transactions and row locks. The runner applies 001.sql, roles.sql and 002.sql before starting the application. FastAPI has no database rights. It evaluates the motor-1 rule set from analytics/main.py and returns a Decimal premium serialized to two places. Both endpoints of the policy period are inclusive. Wear, future incidents and losses at or below deductible are excluded. Eligible payout is capped at the sum insured after the deductible. Essential covers collisions at 1.8% with ₹2,500 deductible. Plus adds theft at 2.5% with ₹1,000 deductible. Dates use UTC. Terms last 365 days.

The API serializes repeated keys by account with a transaction advisory lock. A SHA-256 payload fingerprint prevents key reuse for a different request. Row locks protect competing transitions with distinct keys. A unique approval index and payment primary key provide independent database checks. Each committed command creates one audit event. The trigger blocks ordinary mutation. Database administrators retain administrative powers. Session credentials are synthetic HMAC-derived values. Rotating MASTER changes passwords and requires session invalidation. The runtime API and worker use separate non-owner roles. Documents move into the encrypted sandbox volume after upload.

## HTTP surface

POST /api/v1/login accepts handle and password. POST /api/v1/refresh and /logout take an empty JSON object. All writes require application/json and X-InsureCore set to 1. GET /api/v1/desk?page=1 serves role-scoped lists of up to 20 records per type. GET /api/v1/documents/{id} returns authorized text. POST /api/v1/actions requires an Idempotency-Key UUID. Use a fresh key per intent and preserve it on a network retry. An example request body follows.

```json
{"action":"quote","owner":"maya","plan":"plus","insured":500000}
```

Inspect domain.mjs for the strict action schemas. Failures use safe error text and X-Request-Id. Rating calls have two attempts of 2.5 seconds each. Validation rejection returns 422. A malformed or unavailable rating response returns 503. Express exposes /health and /ready internally. Run `docker compose logs --tail 60 api` for request IDs and status codes. Never share .env, browser cookies or raw configuration output.

## Verification and release

verify.py runs sequentially, stops on failure and stores per-step output under evidence/batch02. The production build uses a single worker with a 1536 MiB Node heap. Tests use one worker. The browser test uses a dedicated save feedback locator to avoid Next route announcements. The npm lockfile pins the verified dependency tree. The workflow runs Python dependency scanning, archives evidence, and transfers tested images for version tags. Publishing requires the release environment. Configure its required reviewers before tagging. Each image has a GitHub source label and at most three push attempts. No tag, deployment, reviewer setting or public URL is asserted by this package.

## Assessment coverage and remaining work

| Area | Implementation and verification |
|---|---|
|01 Frontend|app, status.test.jsx, browser.spec.cjs|
|02 APIs|api.mjs and domain.mjs|
|03 Database|001.sql, transactional integration tests|
|04 Security|Session rotation, ownership and document tests. Separate grants in 002.sql|
|05 Rules|analytics/test_main.py and motor-1|
|06 Analytics|Admin report. Risk indicators in Reports|
|07 Workflow|Appeals, reviewer assignment, idempotency and settlement|
|08 Integrations|Signed sandbox events, document storage, mock identity and notification services|
|09 Containers|Seven Compose services, worker heartbeat and sandbox health|
|10 Governance|CODEOWNERS, review templates and scripts/release.py. Confirm actual settings on GitHub|
|11 CI/CD|Workflow included. Staging, environment approval and run evidence pending|
|12 Tests|Grouped Vitest, Supertest, RTL, pytest and Playwright. Recovery, expiry and replay tests included|
|13 Contracts|docs/openapi.json and docs/postman.json|
|14 Operations|scripts/drill.mjs, scripts/https.py and docs/operations.md. Collect live hosting evidence separately|
|15 Incidents|docs/incidents.md, api.test.mjs, analytics/test_main.py and the outage drill|

The claims assistant cites evidence and leaves all decisions to staff. Batch 03 consolidates diagrams, final evidence, README, report and recording script. The handbook requires an actual hosted environment, a reviewed repository and live evidence. A local run alone cannot establish these.

The local runner creates a one-time, unencrypted PostgreSQL rollback dump in private-backups before migration and checks the archive catalogue. Keep it private. Git and Docker exclude that directory. This is separate from the encrypted backup and restore drill in Batch 03.

## Submission evidence

- evidence/batch01 and evidence/batch02 contain local install and workflow results.
- evidence/reference03 contains a separate Linux fixture test and PostgreSQL restore. Its counts differ from user data.
- evidence/batch03/summary.txt, services.txt, metrics.json and plans.txt come from batch03.cmd.
- evidence/batch03/https.json and release.json are produced only after successful external verification.
- InsureCore_Assessment_Report.pdf captures evidence at generation time. Refresh it after deployment with python -m pip install reportlab followed by python scripts/report.py. Check any updated links and attach the report separately.
- Do not use the local report to assert independent approval, persistent hosting, or a successful tag without corresponding evidence.

[Windows GitHub publication and evidence commands](docs/windows-release.md)
