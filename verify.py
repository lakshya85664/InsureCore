"""Local and CI runner. Never remove a volume or touch another Compose project."""
import hashlib
import hmac
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parent
os.chdir(ROOT)
folder = ROOT / "evidence/batch02"
folder.mkdir(exist_ok=True, parents=True)
envfile = ROOT / ".env"
if not envfile.exists() and not os.environ.get("CI") and (ROOT/"evidence/batch01/summary.txt").exists():
    sys.exit("Existing installation detected. Restore the original .env before upgrading.")
if not envfile.exists():
    with envfile.open("x", encoding="ascii") as file:
        for key in ("DB_PASSWORD", "MASTER", "ENGINE_KEY"):
            print(key + "=" + secrets.token_hex(32), file=file)
        print("SECURE_COOKIE=false", file=file)
env = dict(line.split("=", 1) for line in envfile.read_text().splitlines() if "=" in line)
extra = ("APP_PASSWORD", "WORKER_PASSWORD", "SIGN_KEY", "ARCHIVE_KEY")
for key in extra:
    if key not in env:
        env[key] = secrets.token_hex(32)
        with envfile.open("a",encoding="ascii") as file:
            print("\n"+key+"="+env[key], file=file)
    if len(env[key]) != 64 or any(c not in "0123456789abcdef" for c in env[key]):
        sys.exit("Expected generated hex for "+key)
accounts = "maya arun agent underwriter claims finance admin".split()
if "--accounts" in sys.argv:
    for account in accounts:
        print(account.ljust(15), hmac.new(env["MASTER"].encode(), account.encode(), hashlib.sha256).hexdigest()[:20])
    sys.exit(0)
os.environ.update(env)
os.environ.update(COMPOSE_PARALLEL_LIMIT="1", NEXT_TELEMETRY_DISABLED="1", NO_COLOR="1")
compose = "docker compose -p insurecore12 -f compose.yaml "
summary = folder / "summary.txt"
summary.write_text("InsureCore batch 02\n")


def run(name, command, payload=None):
    print("Running", name, flush=True)
    args = command.split()
    args[0] = shutil.which(args[0]) or args[0]
    result = subprocess.run(args, input=payload, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    log = result.stdout.decode("utf8", errors="replace")
    for key in ("DB_PASSWORD", "MASTER", "ENGINE_KEY")+extra:
        log = log.replace(env[key], "[redacted]")
    (folder / (name + ".txt")).write_text(log, encoding="utf8")
    state = "FAIL" if result.returncode else "PASS"
    with summary.open("a") as file:
        print(state, name, file=file)
    print(state, name, flush=True)
    if result.returncode:
        print(log[-2200:].encode("ascii", "replace").decode())
        sys.exit(1)


run("docker", "docker version")
run("config", compose+"config --quiet")
if "--cached" in sys.argv and not os.environ.get("CI"):
    run("cached_images", "docker image inspect insurecore12-api insurecore12-web insurecore12-worker insurecore12-sandbox insurecore12-analytics --format={{.Id}}")
else:
    run("build", compose+"build")
run("database", compose+"up -d --wait --wait-timeout 120 postgres")
# Capture a private rollback snapshot once before the first upgrade.
backup = ROOT / "private-backups" / "before-batch02.dump"
if not backup.exists() and not os.environ.get("CI"):
    backup.parent.mkdir(exist_ok=True)
    temp = backup.with_suffix(".partial")
    print("Running pre-migration backup", flush=True)
    container_file="/tmp/insurecore-"+secrets.token_hex(8)+".dump"
    def db(*args):
        return subprocess.run(compose.split()+["exec","-T","postgres",*args],check=True,stdout=subprocess.PIPE).stdout
    try:
        db("pg_dump","-Fc","-U","ic","-d","insurecore","-f",container_file)
        db("pg_restore","-l",container_file)
        expected=db("sha256sum",container_file).split()[0].decode()
        subprocess.run(compose.split()+["cp","postgres:"+container_file,str(temp)],check=True)
        if hashlib.sha256(temp.read_bytes()).hexdigest()!=expected:
            sys.exit("Snapshot transfer checksum mismatch")
    finally:
        db("rm","-f",container_file)
    temp.replace(backup)
    with summary.open("a") as file:
        print("PASS pre-migration snapshot catalogue",file=file)
sql = "\n".join(Path(filename).read_text(encoding="utf8") for filename in ["001.sql","roles.sql","002.sql"])
sql = sql.replace("APP_SECRET",env["APP_PASSWORD"]).replace("WORKER_SECRET",env["WORKER_PASSWORD"])
run("migration", compose+"exec -T postgres psql -X -v ON_ERROR_STOP=1 -U ic -d insurecore",sql.encode())
run("startup", compose+"up -d --wait --wait-timeout 180 --no-build")
run("services", compose+"ps")
run("rules", compose+"exec -T analytics python -m pytest -q -p no:cacheprovider")
run("integration", compose+"exec -T api npm test")
if not (ROOT/"node_modules/@playwright/test").exists() or os.environ.get("CI"):
    run("dependencies", "npm ci --no-audit --no-fund")
run("contracts","python contracts.py --check")
run("audit", "npm audit --audit-level=high")
run("format", "npx prettier --check app *.mjs *.jsx *.cjs")
run("chromium", "npx playwright install chromium")
run("browser", "npx playwright test browser.spec.cjs --workers=1")
print("BATCH 02 PASS")
if not os.environ.get("CI"):
    print("Open http://127.0.0.1:18112 and run python verify.py --accounts privately.")
