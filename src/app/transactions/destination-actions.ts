"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";

export async function setInvestmentDestination(form: FormData) {
  const id = form.get("id");
  const destination = form.get("destination");
  if (typeof id !== "string" || !id || typeof destination !== "string" || destination.length > 120) {
    throw new Error("Invalid investment destination.");
  }
  await prisma.transaction.update({
    where: { id, type: "investment" },
    data: { investmentDestination: destination.trim() || null }
  });
  revalidatePath("/dashboard");
  revalidatePath("/transactions");
  revalidatePath("/review");
}
