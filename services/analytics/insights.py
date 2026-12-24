"""Explainable portfolio analytics with an optional Gemini narrative layer."""
from __future__ import annotations

from collections import defaultdict
from statistics import median
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP
from typing import Any


def analyze_business(payload: dict[str, Any]) -> dict[str, Any]:
    projects = payload.get("projects", [])
    expenses = payload.get("expenses", [])
    materials = payload.get("materials", [])
    findings: list[dict[str, Any]] = []
    now = payload.get("as_of")
    forecasts = []
    historical = [p for p in projects if p.get("status") == "COMPLETED" and p.get("planned_duration_days") and int(p.get("budget_paise", 0)) > 0]
    model_predictions = {}
    if len(historical) >= 12:
        import numpy as np
        from sklearn.linear_model import Ridge
        from sklearn.model_selection import KFold, cross_val_predict
        from sklearn.pipeline import make_pipeline
        from sklearn.preprocessing import StandardScaler
        features = lambda p: [float(p["budget_paise"]), float(p["planned_duration_days"])]
        x = np.array([features(p) for p in historical])
        y = np.array([float(p["approved_expenses_paise"]) for p in historical])
        model = make_pipeline(StandardScaler(), Ridge(alpha=1.0))
        predicted = cross_val_predict(model, x, y, cv=KFold(n_splits=4, shuffle=True, random_state=42))
        error = int(round(float(np.mean(np.abs(predicted-y)))))
        model.fit(x, y)
        for p in projects:
            if p.get("status") == "ACTIVE" and p.get("planned_duration_days") and int(p.get("budget_paise", 0)) > 0:
                estimate = max(int(p["approved_expenses_paise"]), int(round(float(model.predict([features(p)])[0]))))
                model_predictions[p["id"]] = {"estimated_total_paise":str(estimate), "validation_mae_paise":str(error), "training_projects":len(historical)}

    for project in projects:
        budget = int(project.get("budget_paise", 0))
        spent = int(project.get("approved_expenses_paise", 0))
        contract = int(project.get("contract_value_paise", 0))
        used = spent / budget if budget else None
        progress = project.get("progress_fraction")
        estimate = int((Decimal(spent) / Decimal(str(progress))).quantize(Decimal("1"), rounding=ROUND_HALF_UP)) if progress is not None and .2 <= progress <= 1 else None
        forecasts.append({"project_id":project["id"], "name":project["name"], "estimated_total_paise":str(estimate) if estimate is not None else None,
                          "remaining_paise":str(max(0, estimate-spent)) if estimate is not None else None,
                          "method":"Constant cost per completed milestone weight" if estimate is not None else "Insufficient completed milestone weight", "as_of":now})
        if project["id"] in model_predictions:
            forecasts[-1]["regression"] = model_predictions[project["id"]]
        if used is not None and used >= 0.85 and project.get("status") == "ACTIVE":
            findings.append({
                "kind": "budget_risk", "severity": "high" if used >= 1 else "warning",
                "title": f"{project['name']} is near its budget limit",
                "detail": f"Approved spending is {used:.0%} of the project budget.",
                "project_id": project["id"], "amount_paise": max(0, spent - budget),
                "action": "Review remaining work and unapproved commitments before authorizing more spending.",
            })
        if contract and spent > contract:
            findings.append({
                "kind": "margin_risk", "severity": "high", "title": f"{project['name']} has negative recorded margin",
                "detail": "Approved expenses currently exceed the recorded contract value.",
                "project_id": project["id"], "amount_paise": spent - contract,
                "action": "Check the contract value and approved expense records with your accountant.",
            })

    amounts_by_category: dict[str, list[int]] = defaultdict(list)
    for expense in expenses:
        amounts_by_category[expense.get("category", "Other")].append(int(expense.get("amount_paise", 0)))
    anomalies = []
    for expense in expenses:
        samples = amounts_by_category[expense.get("category", "Other")]
        if len(samples) < 5:
            continue
        baseline = median(samples)
        if baseline > 0 and int(expense.get("amount_paise", 0)) >= baseline * 3:
            anomalies.append({
                "kind": "unusual_expense", "severity": "warning",
                "title": "Unusually large expense to review",
                "detail": f"{expense.get('description', 'Expense')} is at least 3× the median {expense.get('category', 'Other')} expense.",
                "project_id": expense.get("project_id"), "amount_paise": int(expense.get("amount_paise", 0)),
                "action": "Verify the receipt and category. This is a statistical flag, not a fraud finding.",
                "record_id": expense.get("id"),
            })
    findings.extend(anomalies[:10])

    # Isolation Forest is supplementary to the median checks and requires real category history.
    for category, samples in amounts_by_category.items():
        if len(samples) < 30 or len(set(samples)) < 5:
            continue
        from sklearn.ensemble import IsolationForest
        import numpy as np
        model = IsolationForest(n_estimators=100, contamination=0.05, random_state=42)
        labels = model.fit_predict(np.array(samples, dtype=float).reshape(-1, 1))
        category_rows = [e for e in expenses if e.get("category", "Other") == category]
        already = {f.get("record_id") for f in findings}
        for row, label in zip(category_rows, labels):
            if label == -1 and row.get("id") not in already:
                findings.append({"kind":"statistical_outlier", "severity":"warning", "title":"Expense differs from category history",
                                 "detail":f"An Isolation Forest flagged this {category} record for review.", "project_id":row.get("project_id"),
                                 "record_id":row.get("id"), "amount_paise":int(row.get("amount_paise",0)),
                                 "action":"Check the source record. Statistical flags do not establish fraud."})

    demand = []
    if now:
        today = date.fromisoformat(now)
        for material in materials:
            points = [(date.fromisoformat(p["date"]), Decimal(str(p["quantity"]))) for p in material.get("consumption", [])]
            points = [(d,q) for d,q in points if today-timedelta(days=29) <= d <= today and q > 0]
            dates = {d for d,_ in points}
            span = (max(dates)-min(dates)).days+1 if dates else 0
            if len(dates) < 3 or span < 7:
                demand.append({"name":material["name"], "available":False, "reason":"At least three consumption dates across seven days are required."})
                continue
            daily = sum(q for _,q in points) / Decimal((today-min(dates)).days+1)
            stock = Decimal(str(material["stock"]))
            demand.append({"name":material["name"], "available":True, "daily_quantity":str(daily.quantize(Decimal('.001'))),
                           "next_14_days":str((daily*14).quantize(Decimal('.001'))), "days_remaining":str((stock/daily).quantize(Decimal('.1'))),
                           "unit":material["unit"], "as_of":now, "reason":"Constant average consumption since first recorded use in the last 30 days."})

    low_stock = [m for m in materials if float(m.get("stock", 0)) <= float(m.get("minimum_stock", 0))]
    for material in low_stock:
        findings.append({
            "kind": "low_stock", "severity": "warning", "title": f"Low stock: {material['name']}",
            "detail": f"Available stock is {material['stock']} {material['unit']}; minimum is {material['minimum_stock']}.",
            "project_id": None, "amount_paise": 0,
            "action": "Confirm upcoming site requirements and raise a purchase order if needed.",
        })

    total_contract = sum(int(p.get("contract_value_paise", 0)) for p in projects)
    total_spent = sum(int(p.get("approved_expenses_paise", 0)) for p in projects)
    total_invoiced = sum(int(p.get("invoiced_paise", 0)) for p in projects)
    total_collected = sum(int(p.get("collected_paise", 0)) for p in projects)
    for item in findings:
        item["amount_paise"] = str(item["amount_paise"])
    findings.sort(key=lambda x: ({"high": 0, "warning": 1, "info": 2}.get(x["severity"], 3), x["kind"]))
    return {
        "summary": {
            "projects_analyzed": len(projects), "approved_expenses_paise": str(total_spent),
            "contract_value_paise": str(total_contract), "recorded_margin_paise": str(total_contract - total_spent),
            "receivables_paise": str(max(0, total_invoiced - total_collected)),
            "open_findings": len(findings),
        },
        "findings": findings,
        "cost_forecasts": forecasts,
        "material_demand": demand,
        "method": "explainable_rules_and_robust_category_median",
        "narrative": None,
        "ai_provider": "rules",
        "as_of": now,
        "limits": ["Forecasts are omitted when dated history is insufficient.", "Expense flags identify records for review and do not imply fraud.", "Margin uses recorded contract value minus approved expenses; it is not audited profit."],
    }
