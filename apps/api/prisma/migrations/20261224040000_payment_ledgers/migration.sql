CREATE TABLE "SupplierPayment" (
  "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "purchaseOrderId" TEXT NOT NULL,
  "amountPaise" BIGINT NOT NULL, "reference" TEXT NOT NULL, "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SupplierPayment_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "ExpensePayment" (
  "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "expenseId" TEXT NOT NULL,
  "amountPaise" BIGINT NOT NULL, "reference" TEXT NOT NULL, "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ExpensePayment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SupplierPayment_organizationId_reference_key" ON "SupplierPayment"("organizationId","reference");
CREATE INDEX "SupplierPayment_purchaseOrderId_paidAt_idx" ON "SupplierPayment"("purchaseOrderId","paidAt");
CREATE UNIQUE INDEX "ExpensePayment_organizationId_reference_key" ON "ExpensePayment"("organizationId","reference");
CREATE INDEX "ExpensePayment_expenseId_paidAt_idx" ON "ExpensePayment"("expenseId","paidAt");
ALTER TABLE "SupplierPayment" ADD CONSTRAINT "SupplierPayment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SupplierPayment" ADD CONSTRAINT "SupplierPayment_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ExpensePayment" ADD CONSTRAINT "ExpensePayment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ExpensePayment" ADD CONSTRAINT "ExpensePayment_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
