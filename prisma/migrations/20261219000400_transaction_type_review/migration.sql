ALTER TABLE "Transaction" ADD COLUMN "typeDecision" TEXT;
ALTER TABLE "Transaction" ADD COLUMN "investmentDestination" TEXT;

CREATE TABLE "TransactionTypeChange" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "month" TEXT NOT NULL,
    "changes" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "undoneAt" DATETIME
);

CREATE INDEX "TransactionTypeChange_month_createdAt_idx" ON "TransactionTypeChange"("month", "createdAt");
