"""Enable secure cookies locally, then verify the exact public origin without forwarding credentials."""
import hashlib
import hmac
import http.client
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time
import urllib.parse
from datetime import datetime,timezone

os.chdir(Path(__file__).resolve().parent.parent)
folder=Path("evidence/batch03")
folder.mkdir(parents=True,exist_ok=True)
def check(ok,msg):
    if not ok:raise SystemExit(msg)
def compose(*args):
    return subprocess.run(["docker","compose","-p","insurecore12",*args],capture_output=True,check=True).stdout.decode(errors="replace")
def request(conn,path,body=None):
    headers={"ngrok-skip-browser-warning":"1","X-InsureCore":"1","Content-Type":"application/json"}
    conn.request("POST" if body else "GET",path,json.dumps(body) if body else None,headers)
    r=conn.getresponse()
    data=r.read(1500000)
    conn.close()
    return r,data
args=sys.argv[1:]
check(len(args)==1,"Use --secure, --local, --tunnel or an HTTPS origin.")
arg=args[0]
if arg in ("--secure","--local"):
    enabled=arg=="--secure"
    file=Path(".env")
    text=file.read_text(encoding="utf8")
    value="true" if enabled else "false"
    updated,n=re.subn(r"(?m)^SECURE_COOKIE=.*$","SECURE_COOKIE="+value,text)
    check(n==1,"Expected one SECURE_COOKIE setting.")
    os.environ["SECURE_COOKIE"]=value
    if updated!=text:file.write_text(updated,encoding="utf8")
    compose("up","-d","--no-build","--pull","never","--no-deps","--wait","--wait-timeout","150","api")
    master=dict(x.split("=",1) for x in updated.splitlines() if "=" in x)["MASTER"]
    body={"handle":"arun","password":hmac.new(master.encode(),b"arun",hashlib.sha256).hexdigest()[:20]}
    for i in range(15):
        r,_=request(http.client.HTTPConnection("127.0.0.1",18112,timeout=6),"/api/v1/login",body)
        if r.status!=503:break
        time.sleep(1)
    cookie=r.getheader("Set-Cookie","").lower()
    check(r.status==200 and ("; secure" in cookie)==enabled and "httponly" in cookie and "samesite=strict" in cookie,"Cookie verification failed.")
    print("Cookie check PASS. SECURE_COOKIE="+value)
    sys.exit(0)
if arg=="--tunnel":
    response,data=request(http.client.HTTPConnection("127.0.0.1",4040,timeout=6),"/api/tunnels")
    urls=[t["public_url"] for t in json.loads(data)["tunnels"] if t["public_url"].startswith("https://") and t["config"]["addr"].rstrip("/").endswith(":18112")]
    check(len(urls)==1,"Expected one ngrok HTTPS tunnel for port 18112. Supply the explicit HTTPS origin instead.")
    arg=urls[0]
u=urllib.parse.urlsplit(arg)
check(u.scheme=="https" and u.hostname and u.port in (443,None) and not u.username and not u.password and u.path in ("","/") and not u.query and not u.fragment,"Supply a bare HTTPS origin.")
check(compose("exec","-T","api","node","-p","process.env.SECURE_COOKIE").strip()=="true","Run python scripts\\https.py --secure first.")
def remote(path):
    return request(http.client.HTTPSConnection(u.hostname,443,timeout=20),path)
front,page=remote("/")
check(front.status==200 and b"InsureCore" in page,"Unexpected frontend.")
api,result=remote("/api/v1/desk")
rid=api.getheader("x-request-id","")
check(api.status==401 and json.loads(result).get("error") and re.fullmatch("[0-9a-f-]{36}",rid),"Expected an authenticated InsureCore API boundary.")
time.sleep(1)
check(rid in compose("logs","--tail","150","api"),"Request ID did not match this project.")
origin="https://"+u.hostname
record={"verified_utc":datetime.now(timezone.utc).isoformat(),"origin":origin,"api":origin+"/api/v1","home":200,"unauthenticated_desk":401,"local_request_id":rid,"secure_cookie_config":True}
(folder/"https.json").write_text(json.dumps(record,indent=2),encoding="utf8")
print("HTTPS PASS",origin,origin+"/api/v1")
