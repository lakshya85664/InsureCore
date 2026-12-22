import os
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from secrets import compare_digest

from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

app = FastAPI()
VERSION = "motor-1"
RULES = {"essential": ("0.018", 2500, {"collision"}),
         "plus": ("0.025", 1000, {"collision", "theft"})}


class Risk(BaseModel, extra="forbid"):
    plan: str
    limit: int = Field(ge=50000, le=2000000, strict=True)
    start: date
    end: date
    incident: date | None = None
    cause: str = ""
    loss: int = Field(default=0, ge=0, le=10000000, strict=True)


def calculate(r: Risk):
    if r.plan not in RULES or r.end < r.start:
        raise HTTPException(422, "Invalid plan or period")
    rate, deductible, covered = RULES[r.plan]
    premium = (Decimal(rate)*r.limit).quantize(Decimal(".01"), rounding=ROUND_HALF_UP)
    payout = 0
    if r.incident is not None:
        if not r.start <= r.incident <= min(r.end, date.today()) or r.cause not in covered or r.loss <= deductible:
            raise HTTPException(422, "Outside cover, period or deductible")
        payout = min(r.limit, r.loss-deductible)
    return dict(premium=str(premium), payout=payout, deductible=deductible, version=VERSION)


@app.get("/health")
def health():
    return {"ok": True}


@app.post("/rate")
def rate(r: Risk, authorization: str = Header("")):
    if not compare_digest(authorization, "Bearer "+os.environ["ENGINE_KEY"]):
        raise HTTPException(403)
    return calculate(r)

# Tiny synthetic multinomial naive Bayes model. Unknown vocabulary abstains.
from collections import Counter
from math import log
import re
from typing import Annotated

TRAINING = {
    "repair": "repair garage collision accident bumper invoice vehicle crash damage estimate repair workshop collision",
    "theft": "police stolen missing theft report keys lock stolen vehicle complaint theft investigation missing",
}
COUNTS = {k: Counter(v.split()) for k, v in TRAINING.items()}
VOCAB = set().union(*COUNTS.values())


class Evidence(BaseModel, extra="forbid"):
    texts: list[Annotated[str, Field(min_length=1, max_length=12000)]] = Field(min_length=1, max_length=3)


@app.post("/classify")
def classify(e: Evidence, authorization: str = Header("")):
    if not compare_digest(authorization, "Bearer "+os.environ["ENGINE_KEY"]):
        raise HTTPException(403)
    words = [w for w in re.findall("[a-z]+", " ".join(e.texts).lower()) if w in VOCAB]
    scores = {k: sum(log((c[w]+1)/(sum(c.values())+len(VOCAB))) for w in words)
              for k, c in COUNTS.items()}
    topic = max(scores, key=scores.get) if max(scores.values())-min(scores.values()) > 0.5 else "unclear"
    return {"topic": topic}
