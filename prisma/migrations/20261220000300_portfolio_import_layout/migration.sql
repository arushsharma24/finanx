CREATE TABLE "PortfolioImportLayout" (
    "source" TEXT NOT NULL,
    "sheet" TEXT NOT NULL,
    "signature" TEXT NOT NULL,
    "layout" TEXT NOT NULL,

    PRIMARY KEY ("source", "sheet", "signature")
);
