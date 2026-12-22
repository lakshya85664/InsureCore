"""Explicit GitHub operations. No force pushes or branch protection changes."""
import json,os,re,subprocess,sys
from pathlib import Path
os.chdir(Path(__file__).resolve().parents[1])
repo="lakshya85664/InsureCore"
def require(ok,reason):
    if not ok:sys.exit(reason)
def run(*args):
    return subprocess.check_output(args,text=True).strip()
def api(path):
    return json.loads(run("gh","api","repos/"+repo+path))
mode=sys.argv[1] if len(sys.argv)>1 else "check"
require(mode in ("create","check","tag","evidence"),"Use create, check, tag or evidence")
require(run("gh","api","user","--jq",".login").lower()==repo.split("/")[0],"Check GitHub account.")
require(run("git","branch","--show-current")=="main","Use main.")
require(not run("git","status","--porcelain","--untracked-files=no"),"Commit reviewed edits first.")
for path in run("git","ls-files").splitlines():
    require(not re.search(r"(^|/)(private-backups|node_modules|\.env(?!\.example$))|\.(partial|pem|key|dump|db|enc)$",path,re.I),"Private path tracked: "+path)
require("BATCH" in Path("evidence/batch03/summary.txt").read_text().upper() and "PASS recovery" in Path("evidence/batch03/summary.txt").read_text(),"Run batch03.cmd first.")
if mode=="create":
    require(not run("git","remote"),"A remote already exists. Inspect git remote -v before continuing.")
    subprocess.run(["gh","repo","create",repo,"--private","--source=.","--remote=origin","--push"],check=True)
    sys.exit(0)
require(run("git","remote","get-url","origin").removesuffix(".git") in ["https://github.com/"+repo,"git@github.com:"+repo],"Unexpected origin")
sha=run("git","rev-parse","HEAD")
require(api("/commits/main")["sha"]==sha,"Remote main differs from the local commit.")
tag="v1.0.0"
if mode in ("check","tag"):
    branch=api("/branches/main")
    environment=api("/environments/release")
    require(branch["protected"],"Protect main before publishing.")
    require(any(r["type"]=="required_reviewers" for r in environment.get("protection_rules",[])),"Configure release reviewers.")
    runs=api("/actions/workflows/insurecore.yml/runs?branch=main&event=push")["workflow_runs"]
    require(any(r["head_sha"]==sha and r["conclusion"]=="success" for r in runs),"Wait for successful CI on this commit.")
    print("Remote SHA, protection flag, release reviewers and CI checked.")
    if mode=="tag":
        require(not run("git","ls-remote","--tags","origin","refs/tags/"+tag),"Release tag already exists.")
        if not run("git","tag","-l",tag):run("git","tag","-a",tag,"-m","InsureCore reviewed release")
        require(run("git","rev-list","-n","1",tag)==sha,"Local tag points elsewhere.")
        subprocess.run(["git","push","origin","refs/tags/"+tag],check=True)
else:
    require(api("/commits/"+tag)["sha"]==sha,"Tag does not match.")
    runs=api("/actions/workflows/insurecore.yml/runs?event=push")["workflow_runs"]
    release=next((r for r in runs if r["head_sha"]==sha and r["head_branch"]==tag and r["conclusion"]=="success"),None)
    require(release,"No successful release run for this tag.")
    jobs=api("/actions/runs/"+str(release["id"])+"/jobs")["jobs"]
    require(any(j["name"]=="publish" and j["conclusion"]=="success" for j in jobs),"Publish job not verified.")
    data=dict(repository="https://github.com/"+repo,sha=sha,tag=tag,workflow=release["html_url"],jobs={j["name"]:j["conclusion"] for j in jobs})
    Path("evidence/batch03/release.json").write_text(json.dumps(data,indent=2))
    print(data)
