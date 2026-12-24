ALTER TABLE "StockMovement" ADD COLUMN "projectId" TEXT;
CREATE TABLE "StockTransfer" (
  "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "materialId" TEXT NOT NULL,
  "fromProjectId" TEXT, "toProjectId" TEXT, "quantity" DECIMAL(14,3) NOT NULL,
  "reference" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StockTransfer_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StockTransfer_organizationId_reference_key" ON "StockTransfer"("organizationId", "reference");
CREATE INDEX "StockTransfer_organizationId_materialId_createdAt_idx" ON "StockTransfer"("organizationId", "materialId", "createdAt");
ALTER TABLE "StockTransfer" ADD CONSTRAINT "StockTransfer_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
