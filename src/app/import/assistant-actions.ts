"use server";

import { cookies } from "next/headers";
import { z } from "zod";

import { mappingRequest, statementRequest } from "@/lib/ai/import-assistant";
import { InvalidOutputError, runStructured } from "@/lib/ai/inference";
import { maxPromptBytes } from "@/lib/ai/playground";
import { profileCookie } from "@/lib/ai/profiles";
import { availableProfiles } from "@/lib/ai/server-profiles";
import { matchPdfIssuer, maxStatementBytes, statementFileType } from "@/lib/finance/statement-account-match";
import { prisma } from "@/lib/prisma";

async function suggest<T extends z.ZodTypeAny>(request: { prompt: string; profile: "deep"; schema: T }) {
  if (Buffer.byteLength(request.prompt) > maxPromptBytes) return { error: "Too much text for local AI. Review manually." };
  const profiles = await availableProfiles((await cookies()).get(profileCookie)?.value);
  try {
    return { result: await runStructured(request, profiles) };
  } catch (error) {
    return { error: error instanceof InvalidOutputError ? "No clear match. Review manually." : "Check Ollama and the Deep profile, or continue manually." };
  }
}

export async function suggestMapping(headers: string[]) {
  const parsed = z.array(z.string()).nonempty().safeParse(headers);
  if (!parsed.success) return { error: "No readable headings." };
  return suggest(mappingRequest(parsed.data));
}

export async function identifyStatement(form: FormData) {
  const file = form.get("file");
  if (!(file instanceof File) || statementFileType(file.name) !== "pdf" || !file.size || file.size > maxStatementBytes) {
    return { error: "Choose a PDF under 10 MB." };
  }
  try {
    const { readStatementHeading } = await import("@/lib/finance/credit-card-pdf");
    const heading = await readStatementHeading(await file.arrayBuffer());
    if (heading.text) {
      const response = await suggest(statementRequest(heading.text));
      if (!response.result || response.result.type !== "credit_card" || !response.result.issuer) return response;
      // Require an exact account ending from this page. Issuer-only matches are handled by the structural PDF parser.
      if (heading.endings.length !== 1) return response;
      const accounts = await prisma.account.findMany({
        where: { active: true, type: "credit_card" },
        select: { id: true, name: true, institution: true, type: true, last4: true }
      });
      const account = matchPdfIssuer(response.result.issuer, accounts, heading.endings);
      return { ...response, account };
    }
  } catch {
    return { error: "Could not read the PDF. Check that it is unlocked." };
  }
  return { error: "No readable text on the first page." };
}
