CREATE TABLE "BudgetAllocation" (
 "id" TEXT NOT NULL, "projectId" TEXT NOT NULL, "category" TEXT NOT NULL,
 "amountPaise" BIGINT NOT NULL, "actorId" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "BudgetAllocation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "BudgetAllocation_projectId_category_key" ON "BudgetAllocation"("projectId","category");
ALTER TABLE "BudgetAllocation" ADD CONSTRAINT "BudgetAllocation_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE TABLE "BillingMilestone" (
 "id" TEXT NOT NULL, "projectId" TEXT NOT NULL, "title" TEXT NOT NULL, "amountPaise" BIGINT NOT NULL,
 "dueDate" DATE, "invoiceId" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "BillingMilestone_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "BillingMilestone_invoiceId_key" ON "BillingMilestone"("invoiceId");
CREATE UNIQUE INDEX "BillingMilestone_projectId_title_key" ON "BillingMilestone"("projectId","title");
ALTER TABLE "BillingMilestone" ADD CONSTRAINT "BillingMilestone_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BillingMilestone" ADD CONSTRAINT "BillingMilestone_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
