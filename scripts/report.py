"""Optional local evidence refresh. Requires reportlab."""
from pathlib import Path
import json,os
from reportlab.pdfgen import canvas
from reportlab.lib.utils import simpleSplit
from reportlab.lib.colors import HexColor
os.chdir(Path(__file__).resolve().parent.parent)
out=Path('InsureCore_Assessment_Report.pdf')
c=canvas.Canvas(str(out),pagesize=(595,842))
c.setTitle('InsureCore | Technical Skills Evaluation')
c.setAuthor('Lakshya Paliwal')
navy='#102f37'
teal='#07665b'
soft='#e3f7ed'
ink='#26454c'
def box(x,y,w,h,color):
    c.setFillColor(HexColor(color));c.rect(x,y,w,h,stroke=0,fill=1)
def text(x,y,s,size=11,col=ink,bold=False):
    c.setFillColor(HexColor(col));c.setFont('Helvetica-Bold' if bold else 'Helvetica',size);c.drawString(x,y,s)
def para(y,s,size=11,width=493):
    for line in simpleSplit(s,'Helvetica',size,width):
        text(48,y,line,size);y-=size+5
    return y-8
def page(no,title):
    box(0,720,595,122,navy)
    text(48,803,'INSURECORE    /    TECHNICAL SKILLS EVALUATION                                  PROJECT 12',10,'#85e7c4',True)
    text(48,750,title,26,'#ffffff',True)
    box(48,49,498,1,'#b5d6cb');text(48,30,'Lakshya Paliwal    /    Synthetic motor insurance    /    Orion LMS',9)
    text(507,30,f'0{no} / 03',9,teal,True)
def section(y,t,s):
    text(48,y,t,15,teal,True)
    return para(y-22,s)
page(1,'Insurance policy and claims platform')
y=para(682,'A policyholder can request cover, file evidence and appeal a decision. Underwriters issue policies, claims officers assess evidence, and finance records settlements. All identities, messages and payments are synthetic.',12)
for i,(n,label) in enumerate([('7','Healthy services'),('14','Batch 02 checks'),('20','Reference tests')]):
    x=48+169*i;box(x,522,158,74,soft);text(x+12,558,n,23,teal,True);text(x+12,536,label,10,ink,True)
y=section(488,'One claim from quote to settlement','A Plus policy for INR 500,000 at 2.5% costs INR 12,500. A covered collision with INR 45,000 in damage gives INR 44,000 after the INR 1,000 deductible. FastAPI calculates eligibility with Decimal and a versioned rule. The assigned reviewer must decide before finance can settle.')
y=section(y-14,'How duplicate payouts are prevented','Express locks the request and claim in PostgreSQL. A unique approval index and payment primary key constrain competing decisions. An outbox delivery uses a stable key. A signed callback must match claim, amount and ledger reference. Provider confirmation and local posting are distinct states.')
y=section(y-14,'Evidence and human review','The assistant reads up to three authorized documents. A small naive Bayes classifier identifies repair or theft language and abstains on ambiguous text. A rule-based checklist cites the documents. Staff feedback cannot approve or pay a claim. No real-world prediction accuracy is claimed.')
y=section(y-14,'Evidence basis','The Windows CMD records supplied on 22 December 2026 show all Batch 02 stages passing with seven healthy services. Reference tests include ten Python cases, eight API and component tests and two browser tests. Separate environments and release evidence are identified on page three.')
assert y>48,y
c.showPage()
page(2,'Assessment coverage')
para(685,'Each row identifies the implementation or the evidence needed for review. Coverage does not confer a grade or certify live deployment.')
rows=[
('Frontend','Next.js and Tailwind portal, desktop and mobile Playwright checks.'),
('Business API','Eleven commands with role, ownership and state validation.'),
('Database','001.sql and 002.sql define constraints, indexes and delivery triggers.'),
('Access controls','Session rotation, disabled cross-holder reads and non-owner DB roles.'),
('Rating','Decimal calculations, effective dates, exclusions and deductibles.'),
('Risk analytics','Volume, mean closure time, excess losses and large-loss indicators.'),
('Claims','Assignment, assessment, appeal, approval and settlement replay.'),
('Integrations','Signed sandbox, encrypted archive, identity and notification mocks.'),
('Containers','Seven Compose services. Only the web port binds to loopback.'),
('Governance','CODEOWNERS and review templates. Confirm independent reviews.'),
('CI and release','Workflow tests staging and gates five images. Verify release history.'),
('Testing','Expiry, boundary, concurrency, recovery and authorization tests.'),
('API contracts','OpenAPI and Postman files generated from shared examples.'),
('Operations','Restore drill, metrics, query plans and HTTPS verification script.'),
('Incidents','Five investigations and countermeasures in docs/incidents.md.')]
for i,(k,v) in enumerate(rows):
    y=615-i*36
    if i%2==0:box(42,y-11,510,34,'#eef6f4')
    text(49,y,f'{i+1:02}',10,teal,True);text(75,y,k,10,navy,True);text(186,y,v,9.6)
    assert c.stringWidth(v,'Helvetica',9.6)<362
c.showPage()
page(3,'Recovery and release evidence')
y=section(685,'Reference restore','A PostgreSQL 16.2 fixture used pg_dump and pg_restore directly on Linux. Five policies, two claims, two payments and thirteen audit entries survived the isolated restore. The audit digest and ledger total matched. Thirty encrypted sandbox objects authenticated and a modified backup was rejected. This fixture used a direct subprocess adapter in place of Docker.')
y=section(y-10,'Windows backup investigation','The original external catalogue check failed. A fresh archive was created and listed inside the PostgreSQL container and copied to Windows. A later Docker Hub DNS failure was bypassed using verified cached images. The migration and application tests then passed. The revised installer checks the archive transfer digest.')
folder=Path('evidence/batch03')
def record(name):
    f=folder/name
    return json.loads(f.read_text()) if f.exists() else {}
summary=(folder/'summary.txt').read_text() if (folder/'summary.txt').exists() else ''
url=record('https.json')
release=record('release.json')
y=section(y-10,'Local operations',('Restore, integrity checks and analytics outage recovery passed. See evidence/batch03/summary.txt.' if 'PASS recovery' in summary and 'PASS postgres_restore' in summary else 'Windows Batch 03 restore and analytics interruption results are pending. Run batch03.cmd and retain its summary, plans and service list.'))
y=section(y-10,'HTTPS endpoint',('Verified at '+url['verified_utc']+' on '+url['origin']+'. Check availability before the demonstration. A temporary tunnel does not establish persistent hosting.' if url else 'No public origin was verified in this report. The HTTPS verifier checks TLS, the frontend, protected API and matching local request ID. Persistent hosting and DNS require separate deployment evidence.'))
y=section(y-10,'GitHub and release',('Release '+release['tag']+' at '+release['sha']+'. Workflow evidence is recorded at '+release['workflow'] if release else 'Repository publication, protected branches, reviewer configuration, Actions and GHCR remain unverified. Confirm the release job and retain the workflow URL before claiming publication.'))
y=section(y-10,'Operating limits','This is a synthetic assessment system. Protect both stores and their keys. The current object store is local, notifications are simulated and metrics are point-in-time checks. A hosted installation requires independent monitoring and off-host key custody.')
assert y>48,y
c.save()
print(out)
