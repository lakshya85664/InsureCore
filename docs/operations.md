# Operations and release

## Local recovery drill

Use Node 24, npm 11, Python 3.13, Docker Desktop Linux containers and the verified seven-service stack. Run batch03.cmd during a quiet period. No rebuild or registry pull is requested. The runner stops just this project's worker and API briefly. It also stops analytics to confirm dependency failure. Avoid submitting requests until it finishes. Recovery after interruption is docker compose -p insurecore12 up -d --no-build --pull never --wait.

The runner stores a custom PostgreSQL dump, a consistent SQLite copy and reconciliation metadata inside an AES-256-GCM envelope. It tests tamper rejection, verifies every encrypted object, checks archived document hashes and confirmed payments, and restores into a randomly named temporary database. Only the database it created is dropped. Restore compares audit digest, row counts and ledger totals. The scratch database skips grants and ownership. Roles require separate provisioning in a real recovery. The drill assumes limited synthetic data and uses memory buffers capped at 128 MiB per command.

Protect private-backups, .env and both Docker volumes. Keep offline copies of recovery.key and ARCHIVE_KEY separately from the encrypted snapshot. Keys are initially on this machine for the exercise. The old pre-migration .dump and .partial remain unencrypted. Never commit them. To repeat a non-destructive restore use node scripts/drill.mjs private-backups/REPLACE_WITH_FILE.enc. Never overwrite the live database during the drill. For a disaster, provision isolated infrastructure, restore both stores together, validate counts and reconcile pending deliveries before authorizing cutover.

Inspect evidence/batch03/metrics.json and plans.txt. One query disables sequential scans for diagnostic comparison only. The second uses planner defaults. Small datasets may favor a sequential scan. Investigate any failed delivery, queue age over five minutes, missing evidence, unexpected ledger discrepancy or readiness failure. The snapshot is a point-in-time check. Reports polls every 15 seconds while open. Managed alerting remains operator work.

## HTTPS

Run python scripts\https.py --secure before tunneling. This recreates only the API if needed. Run ngrok http http://127.0.0.1:18112 in another terminal. Never stop a tunnel serving another project without coordinating. Use python scripts\https.py --tunnel or pass the exact current HTTPS origin. The verifier checks TLS trust, the frontend, protected API status and the matching local request ID. It sends no account credentials to the public URL. Close the tunnel before python scripts\https.py --local. Keep secrets and demo credentials out of recordings.

A tunnel is temporary. For persistent hosting use a Linux VM with a DNS name, SSH access controls and an HTTPS reverse proxy on the same host. Install Docker Compose, Node 24 and Python, clone the reviewed release and provision secrets privately. Run python verify.py on an isolated staging stack before switching to secure cookies. Use docs/Caddyfile with the actual hostname. Expose only TLS and HTTP certificate validation ports plus restricted administration. Keep port 18112 bound to loopback. Verify the public origin from that deployment and record the URL, commit, recovery drill and monitoring owner. These steps require the operator's host and DNS access.

## GitHub

Use reviewable commits on main for initial import only. Follow up through feature branches linked to issues. Configure protected main with pull requests, independent approval, code owner review, the verify status check and no force pushes. Add an eligible independent reviewer to CODEOWNERS. Configure the release environment with required reviewers and prevent self approval. Some account plans restrict these controls on private repositories. Do not claim controls that are unavailable.

After a successful main run use python scripts\release.py check then python scripts\release.py tag. Review and approve the release in GitHub. Run python scripts\release.py evidence after successful publication. The helper checks the account, remote, main SHA, branch protection flag, environment reviewers and CI. Verify individual protection rules and reviewer independence in GitHub separately. Five tested images publish under ghcr.io/lakshya85664/insurecore-SERVICE:v1.0.0. Each gets three bounded attempts. CI uses an isolated Compose staging stack on the runner. This does not provision a persistent cloud host.
