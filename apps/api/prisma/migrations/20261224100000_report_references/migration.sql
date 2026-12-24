CREATE TABLE "SiteReportReference" (
 "id" TEXT NOT NULL, "reportId" TEXT NOT NULL, "type" TEXT NOT NULL, "recordId" TEXT NOT NULL,
 "label" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "SiteReportReference_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SiteReportReference_reportId_type_recordId_key" ON "SiteReportReference"("reportId","type","recordId");
ALTER TABLE "SiteReportReference" ADD CONSTRAINT "SiteReportReference_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "DailySiteReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;
