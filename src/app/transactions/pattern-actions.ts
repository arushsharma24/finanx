"use server";

import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/prisma";

export async function setOneOff(formData: FormData) {
  const id = formData.get("id");
  if (typeof id !== "string" || !id) return;
  const isOneOff = formData.get("oneOff") === "1";
  await prisma.transaction.updateMany({
    where: isOneOff ? { id, type: "expense", direction: "outflow", excludeFromSpending: false } : { id },
    data: { isOneOff }
  });
  for (const path of ["/dashboard", "/transactions", "/reports/monthly", "/review"]) revalidatePath(path);
}
