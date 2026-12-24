ALTER TABLE "Organization" ADD COLUMN "address" TEXT, ADD COLUMN "financialYearStartMonth" INTEGER NOT NULL DEFAULT 4, ADD COLUMN "brandColor" TEXT;
ALTER TABLE "Project" ADD COLUMN "actualEnd" TIMESTAMP(3), ADD COLUMN "projectType" TEXT, ADD COLUMN "description" TEXT, ADD COLUMN "archivedAt" TIMESTAMP(3);
ALTER TABLE "Equipment" ADD COLUMN "ownership" TEXT NOT NULL DEFAULT 'OWNED', ADD COLUMN "rentalStart" TIMESTAMP(3), ADD COLUMN "rentalEnd" TIMESTAMP(3), ADD COLUMN "rentalRatePaise" BIGINT;
CREATE TABLE "BudgetRevision" (
 "id" TEXT NOT NULL, "projectId" TEXT NOT NULL, "actorId" TEXT NOT NULL,
 "previousPaise" BIGINT NOT NULL, "revisedPaise" BIGINT NOT NULL, "reason" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "BudgetRevision_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "BudgetRevision_projectId_createdAt_idx" ON "BudgetRevision"("projectId","createdAt");
ALTER TABLE "BudgetRevision" ADD CONSTRAINT "BudgetRevision_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE TABLE "EquipmentEvent" (
 "id" TEXT NOT NULL, "equipmentId" TEXT NOT NULL, "projectId" TEXT, "actorId" TEXT NOT NULL,
 "type" TEXT NOT NULL, "note" TEXT NOT NULL, "eventDate" DATE NOT NULL, "expenseId" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "EquipmentEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "EquipmentEvent_equipmentId_eventDate_idx" ON "EquipmentEvent"("equipmentId","eventDate");
ALTER TABLE "EquipmentEvent" ADD CONSTRAINT "EquipmentEvent_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
