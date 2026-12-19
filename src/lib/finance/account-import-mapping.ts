import { createHash } from "node:crypto";
import type { ImportFileType } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import type { ImportColumnMapping } from "./import-columns";

function mappingId(accountId: string, fileType: ImportFileType, headers: string[]) {
  const layout = createHash("sha256").update(JSON.stringify([...headers].sort())).digest("hex");
  return `statement-mapping-${accountId}-${fileType}-${layout}`;
}

export async function getAccountImportMapping(accountId: string, fileType: ImportFileType, headers: string[]) {
  const record = await prisma.importTemplate.findUnique({ where: { id: mappingId(accountId, fileType, headers) } });
  return record?.active ? JSON.parse(record.mappingJson) as ImportColumnMapping : undefined;
}

export async function saveAccountImportMapping(accountId: string, fileType: ImportFileType, headers: string[], mapping: ImportColumnMapping) {
  const id = mappingId(accountId, fileType, headers);
  const mappingJson = JSON.stringify(mapping);
  await prisma.importTemplate.upsert({
    where: { id },
    create: { id, sourceAccountId: accountId, name: `${fileType.toUpperCase()} statement mapping`, mappingJson },
    update: { active: true, mappingJson }
  });
}


export async function accountsWithSavedImportLayout(accountIds: string[], fileType: ImportFileType, headers: string[]) {
  const ids = accountIds.map((accountId) => mappingId(accountId, fileType, headers));
  const templates = await prisma.importTemplate.findMany({
    where: { id: { in: ids }, active: true },
    select: { sourceAccountId: true }
  });
  return templates.flatMap(({ sourceAccountId }) => sourceAccountId ? [sourceAccountId] : []);
}
