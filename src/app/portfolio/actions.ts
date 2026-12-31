"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";

import { parseEntry, parsePortfolioFile, parsePreparedPortfolio, preparePortfolioFile } from "@/lib/finance/portfolio-import";
import { portfolioLayout, portfolioMapping, type PortfolioLayoutDraft } from "@/lib/finance/portfolio-layout";
import { isSource } from "@/lib/finance/destinations";
import { prisma } from "@/lib/prisma";

function refresh() {
  revalidatePath("/portfolio");
  revalidatePath("/transactions");
  revalidatePath("/import");
  revalidatePath("/transactions/investments/[id]", "page");
}

export async function submitActivity(
  form: FormData, confirmation?: string, requested?: unknown, intent?: "inspect" | "remember"
) {
  const source = String(form.get("source"));
  const file = form.get("file");
  let layout: PortfolioLayoutDraft | undefined;
  let entries: ReturnType<typeof parsePortfolioFile>;
  try {
    if (file instanceof File) {
      if (!file.size || file.size > 8_000_000 || !/\.(csv|xlsx?)$/i.test(file.name)) throw new Error("Select a CSV or Excel file up to 8 MB.");
      if (!isSource(source)) throw new Error("Choose a broker or mutual funds.");
      const config = requested === undefined ? undefined : portfolioLayout.parse(requested);
      const saved = config ? [] : await prisma.portfolioImportLayout.findMany({ where: { source } });
      const recipes = saved.flatMap(({ sheet, signature, layout }) => {
        try {
          const recipe = portfolioLayout.parse(JSON.parse(layout));
          return recipe.mapping ? [{ sheet, signature, mapping: recipe.mapping, stopAt: recipe.stopAt }] : [];
        } catch {
          return [];
        }
      });
      const prepared = preparePortfolioFile(Buffer.from(await file.arrayBuffer()), config, recipes);
      layout = prepared.draft;
      if (intent === "inspect") return { layout };
      entries = parsePreparedPortfolio(prepared, source);
      if (intent === "remember") {
        if (layout.lastRow !== undefined) {
          try {
            parsePreparedPortfolio(prepared, source, true);
          } catch {
            throw new Error("Last data row is for this file only. Add stop text so the saved layout can find the end of future reports.");
          }
        }
        const key = { source, sheet: layout.sheet, signature: prepared.signature };
        const data = JSON.stringify({ sheet: layout.sheet, mapping: portfolioMapping.parse(layout.mapping), stopAt: layout.stopAt });
        await prisma.portfolioImportLayout.upsert({
          where: { source_sheet_signature: key },
          create: { ...key, layout: data },
          update: { layout: data }
        });
        return { layout: { ...layout, saved: true, unmatched: false }, remembered: true };
      }
    } else {
      const fields = Object.fromEntries([...form].map(([key, value]) => [key, String(value).trim()]));
      entries = [parseEntry(source, fields)];
    }
  } catch (error) {
    return { layout, error: error instanceof Error ? error.message : "Unable to read this file." };
  }
  const filename = file instanceof File ? file.name : null;
  const existing = await prisma.portfolioEntry.findMany({ where: { source } });
  const known = new Map(existing.map((item) => [item.fingerprint, item]));
  const fresh = entries.filter((entry) => !known.has(entry.fingerprint));
  for (const entry of entries) {
    const prior = known.get(entry.fingerprint);
    if (prior && (prior.action !== entry.action || String(prior.units) !== String(entry.units) ||
      String(prior.price) !== String(entry.price) || String(prior.usdInr) !== String(entry.usdInr))) {
      return { layout, error: `${entry.instrument} · ${entry.date.toISOString().slice(0, 10)} already has a different entry with this key. Check the activity before replacing it.` };
    }
  }
  if (!fresh.length) return { layout, error: "All entries are already recorded." };
  const token = createHash("sha256").update(JSON.stringify([filename, entries, fresh])).digest("hex");
  if (token !== confirmation) {
    return { layout, token, skipped: entries.length - fresh.length, preview: fresh.map((row) => ({
      date: row.date.toISOString().slice(0, 10), instrument: row.instrument, action: row.action,
      units: row.units?.toString(), price: row.price?.toString(), fx: row.usdInr?.toString()
    })) };
  }
  try {
    await prisma.portfolioEntry.createMany({ data: fresh.map((entry) => ({ ...entry, filename })) });
  } catch {
    return { error: "Could not save this batch. Refresh and preview again." };
  }
  refresh();
  return { saved: fresh.length };
}

export async function removeActivity(form: FormData) {
  await prisma.portfolioEntry.deleteMany({ where: { id: String(form.get("entry")) } });
  refresh();
}

export async function linkActivity(form: FormData) {
  const id = String(form.get("entry"));
  const transactionId = String(form.get("transaction"));
  if (form.has("unlink")) {
    await prisma.portfolioEntry.updateMany({ where: { id, transactionId }, data: { transactionId: null } });
  } else {
    await prisma.$transaction(async (db) => {
      const transaction = await db.transaction.findFirst({ where: { id: transactionId, type: "investment", investmentAllocations: { none: {} } } });
      if (!transaction) return;
      await db.portfolioEntry.updateMany({
        where: { id, transactionId: null, action: transaction.direction === "outflow" ? "buy" : "sell" },
        data: { transactionId }
      });
    });
  }
  refresh();
}
