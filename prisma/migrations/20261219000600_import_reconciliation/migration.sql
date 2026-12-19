ALTER TABLE "StatementImport" ADD COLUMN "rangeStart" TEXT;
ALTER TABLE "StatementImport" ADD COLUMN "rangeEnd" TEXT;

CREATE TABLE "RepaymentLink" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "bankId" TEXT NOT NULL,
  "cardId" TEXT NOT NULL,
  "batchId" TEXT NOT NULL,
  "month" TEXT NOT NULL,
  FOREIGN KEY ("bankId") REFERENCES "Transaction" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY ("cardId") REFERENCES "Transaction" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "RepaymentLink_bankId_key" ON "RepaymentLink"("bankId");
CREATE UNIQUE INDEX "RepaymentLink_cardId_key" ON "RepaymentLink"("cardId");
CREATE INDEX "RepaymentLink_batchId_idx" ON "RepaymentLink"("batchId");

CREATE TABLE "RepaymentRejection" ("signature" TEXT NOT NULL PRIMARY KEY);

CREATE TABLE "ScopedTypeRule" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "accountId" TEXT NOT NULL,
  "direction" TEXT NOT NULL,
  "payee" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "batchId" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "ScopedTypeRule_accountId_direction_payee_key" ON "ScopedTypeRule"("accountId", "direction", "payee");
CREATE INDEX "ScopedTypeRule_batchId_idx" ON "ScopedTypeRule"("batchId");

CREATE TABLE "StatementRowObservation" (
  "statementId" TEXT NOT NULL,
  "rowIndex" INTEGER NOT NULL,
  "transactionId" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "normalizedDescription" TEXT NOT NULL,
  PRIMARY KEY ("statementId", "rowIndex"),
  FOREIGN KEY ("statementId") REFERENCES "StatementImport"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "StatementRowObservation_accountId_idx" ON "StatementRowObservation"("accountId");
CREATE INDEX "StatementRowObservation_transactionId_idx" ON "StatementRowObservation"("transactionId");
