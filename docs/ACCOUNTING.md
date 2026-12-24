# Accounting and inventory

## Money and costs

Money is stored as integer paise. API money fields ending in `Paise` are decimal strings so JavaScript can preserve large values. Inputs accept INR with at most two decimal places. Quantities use PostgreSQL decimal precision to three places.

Approved expenses are the source of incurred project costs. A project recorded margin is contract value minus approved expenses. Budget variance is budget minus approved expenses. Budget utilization is approved expenses divided by budget, when the budget is positive. These figures describe recorded costs and contract value and do not represent audited profit.

Purchase orders represent commitments. Received quantities multiplied by order unit prices establish supplier liabilities. Supplier payments reduce those liabilities. Attendance establishes labour payable and retains the wage rate used on the day. Wage payments and advances reduce the net worker balance.

Client receivables equal invoiced amounts minus recorded client payments. Cash inflows are client payment entries. Cash outflows are expense, supplier and worker payment entries. Cash flow equals inflows minus outflows for the selected period. Project PDF cash flow includes only payments allocated to project expenses and client invoices. Supplier and worker payments do not carry project allocations.

The application does not automatically post purchases or attendance as approved expenses. When recording incurred expenses, reconcile the corresponding purchase and labour records and avoid recording the same cost twice. Similarly, record each cash payment in one ledger only. Tax and statutory payroll compliance are outside the implemented accounting model.

## Inventory

Stock is the sum of receipts and positive adjustments minus consumption and damage. Transfers move quantities between locations and leave organization stock unchanged. Transactions reject insufficient stock at the source location.

Valuation uses organization-wide weighted average cost in chronological movement order. Receipts add quantity and value, and consumption or damage removes value at the current average. Unpriced receipts or adjustments make valuation unknown until the stock is exhausted. Consumption records preserve the rounded average unit cost at posting time. Transfers do not alter total valuation.

## Forecasts

The progress baseline divides approved costs by completed milestone weight as a fraction of total weight. It requires at least 20% completed weight and assumes a constant spending rate. It excludes future commitments. The optional regression uses budget and planned duration from at least 12 completed projects and reports four-fold validation mean absolute error. The output is an estimate.

Material forecasts use the average recorded consumption since the first consumption date in the last 30 days. At least three distinct dates spanning seven days are required. An Isolation Forest is used for categories with at least 30 varied expenses. Anomaly flags are review prompts and do not establish fraud.
