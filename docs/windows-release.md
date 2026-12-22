# Windows release sequence

Run CMD in E:\Tayana_Major_Projects\InsureCore after the operations drill. Use these Git commands for a new, untracked InsureCore folder only. If a repository exists, inspect the remote and preserve its history. Keep private-backups and .env outside the index. Review git status before committing.

```cmd
cd /d E:\Tayana_Major_Projects\InsureCore
git init -b main
git add .gitignore .gitattributes .dockerignore .env.example app analytics *.mjs *.jsx *.cjs *.json *.sql *.py *.cmd Dockerfile nginx.conf compose.yaml sample.txt
git status --short
git commit -m "Implement motor cover, claims, advisory review and signed delivery services"
git add .github scripts docs README.md
git commit -m "Add recovery drills, deployment checks, release pipeline and assessment documentation"
git add evidence/batch01/summary.txt evidence/batch02/summary.txt evidence/batch03/summary.txt evidence/batch03/metrics.json evidence/batch03/plans.txt evidence/batch03/services.txt
git commit -m "Record local assessment checks and restore evidence"
gh auth status
```

If GitHub CLI is missing, install GitHub CLI for Windows and reopen CMD. If signed out, run gh auth login. The following creates a private repository and pushes the commits only when you deliberately run it.

```cmd
python scripts\release.py create
gh run list --limit 3
```

Review required settings in operations.md. Invite an independent reviewer, protect main, and create a release environment with a required reviewer before tagging. Do not report a self-review as independent. If private repository settings are unavailable, ask your evaluator for an approved repository with the required controls.

```cmd
python scripts\release.py check
python scripts\release.py tag
gh run list --limit 3
```

After environment approval and completion of publish, run the evidence command on the tagged commit. Attach evidence separately or via a reviewed follow-up pull request.

```cmd
python scripts\release.py evidence
python -m pip install reportlab
python scripts\report.py
```
