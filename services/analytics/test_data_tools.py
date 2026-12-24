import base64
from io import BytesIO
from openpyxl import Workbook
from fastapi.testclient import TestClient
from main import app, ProjectSnapshot, calculate
from insights import analyze_business

def test_cash_flow_requires_recorded_payments():
    result=calculate(ProjectSnapshot(contract_value_paise=100,budget_paise=80,approved_expenses_paise=50,invoiced_paise=60,collected_paise=20))
    assert result["cash_flow_paise"] is None

def test_import_and_report_formats(monkeypatch):
    monkeypatch.setenv("ANALYTICS_SERVICE_TOKEN","test")
    client=TestClient(app)
    headers={"Authorization":"Bearer test"}
    book=Workbook()
    book.active.append(["name","unit"])
    book.active.append(["Cement","bags"])
    buf=BytesIO()
    book.save(buf)
    body={"format":"xlsx","content":base64.b64encode(buf.getvalue()).decode()}
    response=client.post("/internal/v1/parse-import",json=body,headers=headers)
    assert response.status_code==200
    assert response.json()["rows"][1]==["Cement","bags"]
    book.active.append(["=1+1","bags"])
    buf=BytesIO()
    book.save(buf)
    body["content"]=base64.b64encode(buf.getvalue()).decode()
    assert client.post("/internal/v1/parse-import",json=body,headers=headers).status_code==400
    report={"organization":"Test","title":"Expenses","generated_at":"2026-12-24","columns":["Name"],"rows":[["=1+1"]]}
    for fmt in ["csv","xlsx","pdf"]:
        r=client.post("/internal/v1/table-report?format="+fmt,json=report,headers=headers)
        assert r.status_code==200
        assert len(r.content)>0
    r=client.post("/internal/v1/table-report?format=csv",json=report,headers=headers)
    assert "'=1+1" in r.text

def test_forecasts_require_history_and_use_recorded_consumption():
    project={"id":"p","name":"Site","status":"ACTIVE","budget_paise":10000,"approved_expenses_paise":4000,"contract_value_paise":15000,"progress_fraction":0.5}
    material={"name":"Sand","unit":"m3","stock":12,"minimum_stock":2,"consumption":[{"date":d,"quantity":2} for d in ["2026-12-01","2026-12-04","2026-12-08"]]}
    result=analyze_business({"projects":[project],"materials":[material],"expenses":[],"as_of":"2026-12-08"})
    assert result["cost_forecasts"][0]["estimated_total_paise"]=="8000"
    assert result["material_demand"][0]["available"] is True
    assert result["material_demand"][0]["days_remaining"]=="16.0"
