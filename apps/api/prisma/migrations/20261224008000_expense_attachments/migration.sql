CREATE TABLE "ExpenseAttachment" (
 "id" TEXT NOT NULL, "expenseId" TEXT NOT NULL, "uploadedBy" TEXT NOT NULL,
 "filename" TEXT NOT NULL, "mimeType" TEXT NOT NULL, "content" BYTEA NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "ExpenseAttachment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ExpenseAttachment_expenseId_createdAt_idx" ON "ExpenseAttachment"("expenseId","createdAt");
ALTER TABLE "ExpenseAttachment" ADD CONSTRAINT "ExpenseAttachment_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
