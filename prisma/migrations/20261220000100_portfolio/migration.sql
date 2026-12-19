-- CreateTable
CREATE TABLE "PortfolioEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fingerprint" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "instrument" TEXT NOT NULL,
    "date" DATETIME NOT NULL,
    "action" TEXT NOT NULL,
    "units" DECIMAL,
    "price" DECIMAL,
    "usdInr" DECIMAL,
    "reference" TEXT,
    "filename" TEXT,
    "transactionId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PortfolioEntry_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "PortfolioEntry_fingerprint_key" ON "PortfolioEntry"("fingerprint");

-- CreateIndex
CREATE INDEX "PortfolioEntry_transactionId_idx" ON "PortfolioEntry"("transactionId");

-- CreateIndex
CREATE INDEX "PortfolioEntry_date_idx" ON "PortfolioEntry"("date");
