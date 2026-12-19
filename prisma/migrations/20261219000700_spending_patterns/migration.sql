ALTER TABLE "Transaction" ADD COLUMN "isOneOff" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "InvestmentAllocation" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "contributionId" TEXT NOT NULL,
  "fund" TEXT NOT NULL,
  "folio" TEXT,
  "allottedOn" DATETIME,
  "amount" DECIMAL NOT NULL,
  "units" DECIMAL,
  "nav" DECIMAL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("contributionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "InvestmentAllocation_contributionId_idx" ON "InvestmentAllocation"("contributionId");
