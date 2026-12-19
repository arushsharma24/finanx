CREATE TABLE "MonthImportReview" (
    "accountId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "noActivity" BOOLEAN NOT NULL DEFAULT false,
    "reviewedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY ("accountId", "month"),
    CONSTRAINT "MonthImportReview_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
