"""Internal-only derived project analytics; Node sends authorized, scoped records."""
from decimal import Decimal, InvalidOperation
import hmac
from io import BytesIO
from base64 import b64decode
import csv
from io import StringIO
from zipfile import ZipFile, BadZipFile
from xml.sax.saxutils import escape
import os
from typing import Annotated, Literal
from fastapi import FastAPI, Header, HTTPException, Query, Response
from pydantic import BaseModel, Field, field_validator
from insights import analyze_business

app = FastAPI(title="ConstructIQ Analytics", version="0.1.0")

class ProjectSnapshot(BaseModel):
    contract_value_paise: int = Field(ge=0)
    budget_paise: int = Field(ge=0)
    approved_expenses_paise: int = Field(ge=0)
    invoiced_paise: int = Field(ge=0)
    collected_paise: int = Field(ge=0)
    recorded_cash_out_paise: int | None = Field(default=None, ge=0)

    @field_validator("collected_paise")
    @classmethod
    def collection_cannot_exceed_invoice(cls, value: int, info):
        invoice = info.data.get("invoiced_paise")
        if invoice is not None and value > invoice:
            raise ValueError("collected amount cannot exceed invoiced amount")
        return value

class ExpenseLine(BaseModel):
    date: str
    category: str
    description: str
    amount_paise: int = Field(ge=0)

class ProjectReport(BaseModel):
    organization_name: str = Field(min_length=1, max_length=160)
    project_name: str = Field(min_length=1, max_length=160)
    project_code: str = Field(min_length=1, max_length=40, pattern=r"^[A-Z0-9_-]+$")
    snapshot: ProjectSnapshot
    expenses: list[ExpenseLine] = Field(max_length=5000)

class BusinessProject(BaseModel):
    id: str
    name: str
    status: str
    contract_value_paise: int = Field(ge=0)
    budget_paise: int = Field(ge=0)
    approved_expenses_paise: int = Field(ge=0)
    invoiced_paise: int = Field(ge=0)
    collected_paise: int = Field(ge=0)
    progress_fraction: float | None = Field(default=None, ge=0, le=1)
    planned_duration_days: int | None = Field(default=None, ge=1, le=36500)

class BusinessExpense(BaseModel):
    id: str
    project_id: str | None = None
    category: str
    description: str
    amount_paise: int = Field(ge=0)

class ConsumptionPoint(BaseModel):
    date: str
    quantity: float = Field(gt=0)

class BusinessMaterial(BaseModel):
    name: str
    unit: str
    stock: float
    minimum_stock: float
    consumption: list[ConsumptionPoint] = Field(default_factory=list, max_length=5000)

class BusinessSnapshot(BaseModel):
    projects: list[BusinessProject] = Field(max_length=500)
    expenses: list[BusinessExpense] = Field(max_length=5000)
    materials: list[BusinessMaterial] = Field(max_length=1000)
    as_of: str

class ImportFile(BaseModel):
    format: Literal["csv", "xlsx"]
    content: str = Field(max_length=7_000_000)

@app.post("/internal/v1/parse-import")
def parse_import(payload: ImportFile, authorization: Annotated[str | None, Header()] = None):
    authorize(authorization)
    try:
        raw = b64decode(payload.content, validate=True)
        if len(raw) > 5_000_000:
            raise ValueError("File exceeds 5 MB")
        if payload.format == "csv":
            rows = list(csv.reader(StringIO(raw.decode("utf-8-sig"))))
        else:
            from openpyxl import load_workbook
            with ZipFile(BytesIO(raw)) as archive:
                if len(archive.infolist()) > 1000 or sum(i.file_size for i in archive.infolist()) > 40_000_000:
                    raise ValueError("Workbook is too large")
            book = load_workbook(BytesIO(raw), read_only=True, data_only=False, keep_links=False)
            try:
                sheet = book.worksheets[0]
                if sheet.max_row and sheet.max_row > 5001 or sheet.max_column and sheet.max_column > 30:
                    raise ValueError("Workbook exceeds row or column limit")
                rows = []
                for row in sheet.iter_rows():
                    if any(c.data_type == "f" for c in row):
                        raise ValueError("Formulas are not accepted")
                    rows.append([str(c.value)[:1000] if c.value is not None else "" for c in row])
            finally:
                book.close()
        if not rows or len(rows) > 5001 or any(len(r) > 30 or any(len(c) > 1000 for c in r) for r in rows):
            raise ValueError("File exceeds row, column or cell limits")
        return {"rows": rows}
    except (ValueError, UnicodeError, BadZipFile, csv.Error, OSError, KeyError) as exc:
        raise HTTPException(400, str(exc)) from exc

class TableReport(BaseModel):
    organization: str = Field(max_length=160)
    title: str = Field(max_length=120)
    generated_at: str = Field(max_length=40)
    columns: list[str] = Field(min_length=1, max_length=20)
    rows: list[list[str]] = Field(max_length=5000)

@app.post("/internal/v1/table-report")
def table_report(payload: TableReport, authorization: Annotated[str | None, Header()] = None, format: Literal["pdf", "xlsx", "csv"] = Query()):
    authorize(authorization)
    if any(len(row) != len(payload.columns) or any(len(c) > 1000 for c in row) for row in payload.rows):
        raise HTTPException(400, "Invalid report rows")
    output = BytesIO()
    if format == "csv":
        stream = StringIO()
        writer = csv.writer(stream)
        writer.writerow([safe_spreadsheet_text(c) for c in payload.columns])
        writer.writerows([[safe_spreadsheet_text(c) for c in row] for row in payload.rows])
        output.write(stream.getvalue().encode("utf-8-sig"))
        media = "text/csv"
    elif format == "xlsx":
        from openpyxl import Workbook
        book = Workbook()
        sheet = book.active
        sheet.title = "Report"
        sheet.append([safe_spreadsheet_text(payload.organization), safe_spreadsheet_text(payload.title)])
        sheet.append([payload.generated_at])
        sheet.append([safe_spreadsheet_text(c) for c in payload.columns])
        for row in payload.rows:
            sheet.append([safe_spreadsheet_text(c) for c in row])
        sheet.freeze_panes = "A4"
        book.save(output)
        media = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    else:
        from reportlab.lib import colors
        from reportlab.lib.styles import getSampleStyleSheet
        from reportlab.lib.pagesizes import A4, landscape
        from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, LongTable, TableStyle
        styles = getSampleStyleSheet()
        doc = SimpleDocTemplate(output, pagesize=landscape(A4), leftMargin=30, rightMargin=30)
        def para(value):
            return Paragraph(escape(value[:300]), styles["BodyText"])
        data = [[para(c) for c in payload.columns]] + [[para(c) for c in row] for row in payload.rows]
        table = LongTable(data, repeatRows=1, colWidths=[doc.width / len(payload.columns)] * len(payload.columns))
        table.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,0),colors.lightgrey),("VALIGN",(0,0),(-1,-1),"TOP"),("LINEBELOW",(0,0),(-1,0),0.5,colors.grey)]))
        doc.build([Paragraph(escape(payload.title), styles["Title"]), para(payload.organization + " | " + payload.generated_at), Spacer(1,12), table])
        media = "application/pdf"
    return Response(content=output.getvalue(), media_type=media)

def authorize(authorization: str | None):
    token = os.getenv("ANALYTICS_SERVICE_TOKEN")
    if not token:
        raise HTTPException(503, "Internal analytics authentication is not configured")
    if not authorization or not authorization.startswith("Bearer ") or not hmac.compare_digest(authorization[7:], token):
        raise HTTPException(401, "Invalid internal service credentials")

def calculate(snapshot: ProjectSnapshot) -> dict:
    cost = Decimal(snapshot.approved_expenses_paise)
    contract = Decimal(snapshot.contract_value_paise)
    budget = Decimal(snapshot.budget_paise)
    variance = budget - cost
    profit = contract - cost
    return {
        "approved_expenses_paise": int(cost),
        "budget_variance_paise": int(variance),
        "budget_used_percent": float((cost / budget * 100).quantize(Decimal("0.01"))) if budget else None,
        "recorded_contract_margin_paise": int(profit),
        "recorded_contract_margin_percent": float((profit / contract * 100).quantize(Decimal("0.01"))) if contract else None,
        "invoiced_paise": snapshot.invoiced_paise,
        "collected_paise": snapshot.collected_paise,
        "outstanding_receivables_paise": snapshot.invoiced_paise - snapshot.collected_paise,
        "cash_flow_paise": snapshot.collected_paise - snapshot.recorded_cash_out_paise if snapshot.recorded_cash_out_paise is not None else None,
        "forecast": {"available": False, "reason": "Forecasting requires an adequate dated history of actual project records."},
    }

@app.get("/health")
def health():
    return {"ok": True, "service": "constructiq-analytics"}

@app.post("/internal/v1/project-summary")
def project_summary(payload: ProjectSnapshot, authorization: Annotated[str | None, Header()] = None):
    authorize(authorization)
    return calculate(payload)

@app.post("/internal/v1/business-insights")
async def business_insights(payload: BusinessSnapshot, authorization: Annotated[str | None, Header()] = None):
    authorize(authorization)
    result = analyze_business(payload.model_dump())
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key or not result["findings"]:
        return result
    # Gemini receives only the already-scoped, derived findings. It cannot query or mutate business data.
    prompt_data = {"summary": result["summary"], "findings": result["findings"], "limits": result["limits"]}
    try:
        import httpx
        async with httpx.AsyncClient(timeout=12) as client:
            response = await client.post(
                "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
                params={"key": api_key},
                json={
                    "systemInstruction": {"parts": [{"text": "You are ConstructIQ's construction business analyst. Use only the supplied facts. Never invent causes, dates, forecasts, or records. Be concise and practical. If the data is sparse, say so."}]},
                    "contents": [{"role": "user", "parts": [{"text": f"Summarize these verified metrics and findings: {prompt_data}"}]}],
                    "tools": [{"functionDeclarations": [{
                        "name": "write_executive_summary",
                        "description": "Return a concise evidence-based summary and up to three practical next steps from the supplied findings only.",
                        "parameters": {"type": "OBJECT", "properties": {
                            "summary": {"type": "STRING"},
                            "next_steps": {"type": "ARRAY", "items": {"type": "STRING"}},
                        }, "required": ["summary", "next_steps"]},
                    }]}],
                    "toolConfig": {"functionCallingConfig": {"mode": "ANY", "allowedFunctionNames": ["write_executive_summary"]}},
                },
            )
            response.raise_for_status()
            parts = response.json().get("candidates", [{}])[0].get("content", {}).get("parts", [])
            call = next((part.get("functionCall") for part in parts if part.get("functionCall", {}).get("name") == "write_executive_summary"), None)
            if call and isinstance(call.get("args", {}).get("summary"), str):
                result["narrative"] = call["args"]["summary"][:1200]
                result["next_steps"] = [str(x)[:300] for x in call["args"].get("next_steps", [])[:3]]
                result["ai_provider"] = "gemini-2.5-flash"
    except Exception:
        # Keep the deterministic insight engine available if the optional provider is down.
        result["provider_status"] = "Gemini unavailable; showing verified rule-based insights."
    return result

def safe_spreadsheet_text(value: str) -> str:
    return "'" + value if value.startswith(("=", "+", "-", "@")) else value

@app.post("/internal/v1/project-report")
def project_report(payload: ProjectReport, authorization: Annotated[str | None, Header()] = None, format: Literal["pdf", "xlsx"] = Query()):
    authorize(authorization)
    summary = calculate(payload.snapshot)
    output = BytesIO()
    if format == "xlsx":
        from openpyxl import Workbook
        from openpyxl.styles import Font, PatternFill
        book = Workbook()
        sheet = book.active
        sheet.title = "Project summary"
        rows = [
            ["ConstructIQ project report", ""],
            ["Organization", safe_spreadsheet_text(payload.organization_name)],
            ["Project", safe_spreadsheet_text(payload.project_name)],
            ["Project code", safe_spreadsheet_text(payload.project_code)],
            ["Contract value (paise)", payload.snapshot.contract_value_paise],
            ["Approved expenses (paise)", payload.snapshot.approved_expenses_paise],
            ["Recorded contract margin (paise)", summary["recorded_contract_margin_paise"]],
            ["Budget variance (paise)", summary["budget_variance_paise"]],
            ["Invoiced (paise)", payload.snapshot.invoiced_paise],
            ["Collected (paise)", payload.snapshot.collected_paise],
            ["Cash flow (paise)", summary["cash_flow_paise"]],
        ]
        for row in rows:
            sheet.append(row)
        sheet.freeze_panes = "A2"
        sheet.column_dimensions["A"].width = 38
        sheet.column_dimensions["B"].width = 42
        for cell in sheet[1]:
            cell.font = Font(color="FFFFFF", bold=True)
            cell.fill = PatternFill("solid", fgColor="276C53")
        expenses = book.create_sheet("Approved expenses")
        expenses.append(["Date", "Category", "Description", "Amount (paise)"])
        for line in payload.expenses:
            expenses.append([line.date, safe_spreadsheet_text(line.category), safe_spreadsheet_text(line.description), line.amount_paise])
        expenses.freeze_panes = "A2"
        expenses.column_dimensions["A"].width = 16
        expenses.column_dimensions["B"].width = 24
        expenses.column_dimensions["C"].width = 60
        expenses.column_dimensions["D"].width = 20
        book.save(output)
        media_type, extension = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx"
    else:
        from reportlab.lib.pagesizes import A4
        from reportlab.pdfgen import canvas
        pdf = canvas.Canvas(output, pagesize=A4)
        width, height = A4
        pdf.setTitle(f"Project report — {payload.project_code}")
        y = height - 56
        pdf.setFont("Helvetica-Bold", 18)
        pdf.drawString(48, y, "ConstructIQ project report")
        y -= 32
        pdf.setFont("Helvetica", 11)
        for label, value in [("Organization", payload.organization_name), ("Project", payload.project_name), ("Code", payload.project_code)]:
            pdf.drawString(48, y, f"{label}: {value[:100]}")
            y -= 18
        y -= 8
        for label, key in [("Contract value", "contract_value_paise"), ("Approved expenses", "approved_expenses_paise"), ("Recorded contract margin", "recorded_contract_margin_paise"), ("Budget variance", "budget_variance_paise"), ("Invoiced", "invoiced_paise"), ("Collected", "collected_paise"), ("Cash flow", "cash_flow_paise")]:
            pdf.drawString(48, y, f"{label} (paise): {summary.get(key, getattr(payload.snapshot, key, 0))}")
            y -= 17
        y -= 12
        pdf.setFont("Helvetica-Bold", 12)
        pdf.drawString(48, y, "Approved expense records")
        y -= 22
        pdf.setFont("Helvetica", 8)
        for line in payload.expenses:
            if y < 55:
                pdf.showPage()
                y = height - 50
                pdf.setFont("Helvetica", 8)
            text = f"{line.date} | {line.category[:24]} | {line.description[:72]} | {line.amount_paise} paise"
            pdf.drawString(48, y, text)
            y -= 13
        pdf.save()
        media_type, extension = "application/pdf", "pdf"
    return Response(content=output.getvalue(), media_type=media_type, headers={"Content-Disposition": f'attachment; filename="project-{payload.project_code}.{extension}"'})
