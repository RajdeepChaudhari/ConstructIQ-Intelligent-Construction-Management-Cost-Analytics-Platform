from insights import analyze_business


def test_budget_risk_and_margin_use_only_actual_records():
    result = analyze_business({
        "as_of": "2026-12-24",
        "projects": [{"id": "p1", "name": "Site A", "status": "ACTIVE", "budget_paise": 10000,
                      "approved_expenses_paise": 9200, "contract_value_paise": 8000,
                      "invoiced_paise": 5000, "collected_paise": 3000}],
        "expenses": [], "materials": [],
    })
    assert result["summary"]["recorded_margin_paise"] == "-1200"
    assert result["summary"]["receivables_paise"] == "2000"
    assert {item["kind"] for item in result["findings"]} == {"budget_risk", "margin_risk"}
    assert all("fraud" not in item["title"].lower() for item in result["findings"])


def test_expense_outlier_requires_enough_same_category_history():
    expenses = [{"id": str(i), "category": "Materials", "description": f"Record {i}", "amount_paise": 1000}
                for i in range(4)]
    expenses.append({"id": "large", "category": "Materials", "description": "Cement delivery", "amount_paise": 4000})
    result = analyze_business({"projects": [], "expenses": expenses, "materials": [], "as_of": "2026-12-24"})
    flags = [item for item in result["findings"] if item["kind"] == "unusual_expense"]
    assert len(flags) == 1
    assert flags[0]["record_id"] == "large"
    assert "not a fraud finding" in flags[0]["action"]


def test_low_stock_finding_is_explainable_and_no_history_has_no_forecast():
    result = analyze_business({"projects": [], "expenses": [], "materials": [
        {"name": "Steel", "unit": "kg", "stock": 8, "minimum_stock": 10}], "as_of": "2026-12-24"})
    assert result["findings"][0]["kind"] == "low_stock"
    assert result["summary"]["projects_analyzed"] == 0
    assert result["ai_provider"] == "rules"
