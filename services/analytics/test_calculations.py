from decimal import Decimal
import pytest
from main import ProjectSnapshot, calculate

def test_profitability_and_cash_flow_are_separate():
    r=calculate(ProjectSnapshot(contract_value_paise=1_000_000,budget_paise=800_000,approved_expenses_paise=500_000,invoiced_paise=600_000,collected_paise=250_000,recorded_cash_out_paise=500_000))
    assert r['recorded_contract_margin_paise']==500_000
    assert r['cash_flow_paise']==-250_000
    assert r['outstanding_receivables_paise']==350_000

def test_zero_budget_does_not_divide_by_zero():
    r=calculate(ProjectSnapshot(contract_value_paise=0,budget_paise=0,approved_expenses_paise=100,invoiced_paise=0,collected_paise=0))
    assert r['budget_used_percent'] is None
    assert r['recorded_contract_margin_percent'] is None
    assert r['budget_variance_paise']==-100

def test_rejects_collections_above_invoices():
    with pytest.raises(ValueError):
        ProjectSnapshot(contract_value_paise=0,budget_paise=0,approved_expenses_paise=0,invoiced_paise=100,collected_paise=101)
from fastapi.testclient import TestClient
from main import app


def test_internal_endpoint_requires_token(monkeypatch):
    monkeypatch.setenv('ANALYTICS_SERVICE_TOKEN', 'local-test-token')
    client = TestClient(app)
    body = {'contract_value_paise': 1000, 'budget_paise': 800, 'approved_expenses_paise': 400, 'invoiced_paise': 500, 'collected_paise': 200, 'recorded_cash_out_paise': 400}
    assert client.post('/internal/v1/project-summary', json=body).status_code == 401
    response = client.post('/internal/v1/project-summary', json=body, headers={'Authorization': 'Bearer local-test-token'})
    assert response.status_code == 200
    assert response.json()['cash_flow_paise'] == -200

def test_spreadsheet_text_escapes_formulas():
    from main import safe_spreadsheet_text
    assert safe_spreadsheet_text('=HYPERLINK("x")').startswith("'")
    assert safe_spreadsheet_text('normal note') == 'normal note'

def test_report_payload_rejects_unsafe_filename_code():
    from pydantic import ValidationError
    from main import ProjectReport
    with pytest.raises(ValidationError):
        ProjectReport(
            organization_name='Buildwise',
            project_name='Site',
            project_code='../bad',
            snapshot=ProjectSnapshot(contract_value_paise=0, budget_paise=0, approved_expenses_paise=0, invoiced_paise=0, collected_paise=0),
            expenses=[],
        )
