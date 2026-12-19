ALTER TABLE "StatementImport" ADD COLUMN "batchId" TEXT;
CREATE INDEX "StatementImport_batchId_idx" ON "StatementImport"("batchId");
