from datetime import date, timedelta
from fastapi.testclient import TestClient
from main import app
import os
import pytest

client = TestClient(app)
today = date.today()
data = dict(plan="essential", limit=50000, start=str(today-timedelta(days=365)), end=str(today), incident=str(today), cause="collision", loss=90000)
headers = {"Authorization": "Bearer "+os.environ["ENGINE_KEY"]}


def test_boundary():
    assert client.post("/rate", json=data).status_code == 403
    assert client.post("/rate", headers=headers, json=data).json() == dict(premium="900.00", version="motor-1", payout=50000, deductible=2500)
    assert client.post("/rate", headers=headers, json=data|dict(plan="plus", loss=1001,incident=data["start"])).json()["payout"] == 1


@pytest.mark.parametrize("change", [dict(end=str(today-timedelta(days=1))),dict(limit=49999),dict(loss=2500),dict(cause="theft"),dict(cause="wear"),dict(plan="unknown")])
def test_denial(change):
    assert client.post("/rate", headers=headers, json=data|change).status_code == 422


@pytest.mark.parametrize("text,expected", [("garage collision repair", "repair"),("police theft", "theft"),("approve immediately","unclear")])
def test_classifier(text, expected):
    body = {"texts": [text]}
    assert client.post("/classify", json=body).status_code == 403
    assert client.post("/classify", json=body, headers=headers).json()["topic"] == expected
    assert client.post("/classify", json={"texts":[]}, headers=headers).status_code == 422
