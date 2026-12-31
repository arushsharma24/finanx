import { revalidatePath } from "next/cache";
import { z } from "zod";

import { applyChatPreview } from "@/lib/ai/chat-review";
import { maxReviewRows } from "@/lib/ai/chat-types";
import { checkRequest, error } from "@/lib/ai/http";
import { StaleCategoryReview } from "@/lib/finance/review-categories";

const input = z.object({
  token: z.string().uuid(),
  ids: z.array(z.string().min(1).max(100)).min(1).max(maxReviewRows)
}).strict();

export async function POST(request: Request) {
  const rejected = checkRequest(request);
  if (rejected) return rejected;
  const body = input.safeParse(await request.json().catch(() => null));
  if (!body.success) return error("Choose at least one expense from the preview.", 400);
  let count;
  try {
    count = await applyChatPreview(body.data.token, body.data.ids);
  } catch (cause) {
    if (cause instanceof StaleCategoryReview) {
      return error("An expense or category changed. Ask for a fresh preview before applying.", 409);
    }
    return error("Finanx could not save the category changes. Ask for a fresh preview and try again.", 500);
  }
  if (count === null) return error("This selection no longer matches an active preview. Ask for a fresh one.", 409);
  for (const path of ["/dashboard", "/review", "/transactions", "/categorize", "/categorize/assistant", "/categories", "/reports/monthly"]) {
    revalidatePath(path);
  }
  return Response.json({ count }, { headers: { "Cache-Control": "no-store" } });
}
