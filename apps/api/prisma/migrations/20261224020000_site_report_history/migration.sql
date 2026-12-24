CREATE TABLE "SiteAttachment" (
  "id" TEXT NOT NULL, "reportId" TEXT NOT NULL, "uploadedBy" TEXT NOT NULL,
  "filename" TEXT NOT NULL, "mimeType" TEXT NOT NULL, "content" BYTEA NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SiteAttachment_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "SiteReportEvent" (
  "id" TEXT NOT NULL, "reportId" TEXT NOT NULL, "actorId" TEXT NOT NULL,
  "action" TEXT NOT NULL, "note" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SiteReportEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SiteAttachment_reportId_createdAt_idx" ON "SiteAttachment"("reportId", "createdAt");
CREATE INDEX "SiteReportEvent_reportId_createdAt_idx" ON "SiteReportEvent"("reportId", "createdAt");
ALTER TABLE "SiteAttachment" ADD CONSTRAINT "SiteAttachment_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "DailySiteReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SiteReportEvent" ADD CONSTRAINT "SiteReportEvent_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "DailySiteReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;
