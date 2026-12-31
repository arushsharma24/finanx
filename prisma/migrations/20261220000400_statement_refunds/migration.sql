ALTER TABLE "Transaction" ADD COLUMN "refundExpenseId" TEXT REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Transaction_refundExpenseId_idx" ON "Transaction"("refundExpenseId");
