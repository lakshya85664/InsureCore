"""Generate both client artifacts from one set of examples and constraints."""
import json
import sys
from pathlib import Path

base = "http://127.0.0.1:18112/api/v1"
spec = {"openapi":"3.0.3","info":{"title":"InsureCore motor sandbox","version":"0.2.0"},
        "servers":[{"url":base}],"paths":{},"components":{"securitySchemes":{"session":{"type":"apiKey","in":"cookie","name":"ic12"}}},"security":[{"session":[]}]}
collection = {"info":{"name":"InsureCore • sandbox","schema":"https://schema.getpostman.com/json/collection/v2.1.0/collection.json"},
              "variable":[{"key":"base","value":base},{"key":"handle","value":"maya"},{"key":"password","value":""}],"item":[]}
actions = {
    "quote":("holder or agent",dict(plan="plus",insured=500000,owner="maya")),
    "issue":("underwriter",dict(id=1)),
    "renew":("underwriter, final 30 days",dict(id=1)),
    "endorse":("holder",dict(id=1,nominee="Demo nominee")),
    "file":("holder",dict(id=1,incident="2026-12-22",cause="collision",loss=45000)),
    "upload":("holder",dict(id=1,content="Synthetic repair invoice")),
    "assign":("claims",dict(id=1)),
    "approve":("assigned claims officer",dict(id=1,reason="Evidence reviewed")),
    "decline":("assigned claims officer",dict(id=1,reason="Evidence incomplete")),
    "appeal":("holder",dict(id=1,reason="Updated repair estimate")),
    "settle":("finance",dict(id=1))
}
def schema(body):
    props={}
    for k,v in body.items():
        item={"type":"integer","minimum":1,"maximum":2147483647} if isinstance(v,int) else {"type":"string"}
        if k=="action": item["enum"]=[v]
        if k=="insured":item.update(minimum=50000,maximum=2000000)
        if k=="loss":item.update(maximum=10000000)
        if k=="incident":item.update(format="date")
        if k=="plan":item["enum"]=["plus","essential"]
        if k=="cause":item["enum"]=["collision","theft","wear"]
        if k=="owner":item["enum"]=["maya","arun"]
        if k=="reason":item.update(minLength=5,maxLength=500)
        if k=="nominee":item.update(minLength=2,maxLength=70)
        if k=="content":item.update(minLength=1,maxLength=12000)
        if k=="disposition":item["enum"]=["acknowledged","dismissed"]
        if k in ("receipt","reference"):item.update(format="uuid")
        props[k]=item
    result={"type":"object","additionalProperties":False,"properties":props,"example":body}
    if props:result["required"]=list(props)
    return result

def endpoint(path,title,body=None):
    method="GET" if body is None else "POST"
    headers={} if body is None else {"X-InsureCore":"1"}
    if path=="actions":headers["Idempotency-Key"]="{{$guid}}"
    if path=="webhook":headers.update({"X-Time":"{{timestamp}}","X-Sign":"{{signature}}"})
    params=[{"in":"header","name":k,"required":True,"schema":{"type":"string"}} for k in headers]
    if "{id}" in path:params.append({"name":"id","in":"path","required":True,"schema":{"type":"integer","minimum":1}})
    if path=="desk":params.append({"name":"page","in":"query","schema":{"type":"integer","minimum":1,"maximum":100000}})
    entry={"summary":title,"parameters":params,"responses":{str(code):{"description":label} for code,label in [(200,"JSON result"),(400,"Invalid request"),(401,"Session expired"),(403,"Forbidden"),(404,"Record unavailable"),(409,"State or duplicate conflict"),(422,"Eligibility failed"),(429,"Rate limited"),(503,"Dependency unavailable")]}}
    if path in ("login","webhook"):entry["security"]=[]
    if body is not None:
        entry["requestBody"]={"required":True,"content":{"application/json":{"schema":schema(body)}}}
        headers["Content-Type"]="application/json"
    if path=="actions":
        if path not in spec["paths"]:
            entry["summary"]="Execute an insurance action. Reuse a UUID only for an identical retry."
            entry["requestBody"]["content"]["application/json"]["schema"]={"oneOf":[dict(schema(dict(action=a,**b)),description=role) for a,(role,b) in actions.items()]}
        else:entry=spec["paths"][path]["post"]
    spec["paths"][path]={method.lower():entry}
    req={"method":method,"url":"{{base}}/"+path.replace("{id}","1"),"header":[{"key":k,"value":v} for k,v in headers.items()]}
    if body is not None:req["body"]={"mode":"raw","raw":json.dumps(body,indent=2)}
    collection["item"].append({"name":title,"request":req})
endpoint("login","Sign in",dict(handle="{{handle}}",password="{{password}}"))
endpoint("refresh","Rotate session",{})
endpoint("desk","Current account portfolio")
for action,(role,fields) in actions.items():endpoint("actions",action+" • "+role,dict(action=action,**fields))
endpoint("documents/{id}","Authorized text evidence")
endpoint("assist","Assigned officer • generate advisory checklist",dict(id=1))
endpoint("feedback","Acknowledge or dismiss advisory",dict(id=1,disposition="acknowledged"))
endpoint("operations","Administrator metrics")
endpoint("recover","Administrator retry of failed delivery",dict(id=1))
endpoint("webhook","Signed provider callback • see docs/integrations.md",dict(claim=1,amount=44000,receipt="11111111-1111-4111-8111-111111111111",reference="22222222-2222-4222-8222-222222222222"))
endpoint("logout","Revoke session",{})
spec["paths"]={"/"+k:v for k,v in spec["paths"].items()}
for name,data in [("openapi",spec),("postman",collection)]:
    file=Path("docs")/(name+".json")
    if "--check" in sys.argv:
        if json.loads(file.read_text(encoding="utf8")) != data:sys.exit("Stale contract "+name)
    else:
        file.parent.mkdir(exist_ok=True)
        file.write_text(json.dumps(data,indent=2)+"\n",encoding="utf8")
print("Verified",len(spec["paths"]),"paths,",len(actions),"action schemas,",len(collection["item"]),"requests")
