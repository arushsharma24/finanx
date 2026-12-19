import { NextRequest, NextResponse } from "next/server";

import { inferenceInput, runLocal } from "@/lib/ai/inference";
import { localArchitecture, localModels } from "@/lib/ai/ollama";
import { modelProfiles, profileCookie, readProfiles } from "@/lib/ai/profiles";
import { availableProfiles } from "@/lib/ai/server-profiles";
import { checkRequest, error, inferenceError } from "@/lib/ai/http";

export async function GET(request: NextRequest) {
  try {
    const models = await localModels(AbortSignal.any([request.signal, AbortSignal.timeout(4000)]));
    return Response.json({ models, profiles: readProfiles(request.cookies.get(profileCookie)?.value, models) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return error("Cannot reach Ollama. Start Ollama on this computer, then refresh the model list.", 503);
  }
}

export async function PUT(request: Request) {
  const rejected = checkRequest(request);
  if (rejected) return rejected;
  const profiles = modelProfiles.safeParse(await request.json().catch(() => null));
  if (!profiles.success) return error("Choose a model for both profiles.", 400);

  try {
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(6000)]);
    const models = await localModels(signal);
    for (const name of new Set(Object.values(profiles.data))) {
      if (!models.some((model) => model.name === name) || !(await localArchitecture(name, signal))) {
        return error("Refresh the list and choose installed local text models.", 400);
      }
    }
    const response = NextResponse.json({ profiles: profiles.data });
    response.cookies.set(profileCookie, JSON.stringify(profiles.data), {
      httpOnly: true, sameSite: "strict", path: "/", maxAge: 365 * 24 * 60 * 60
    });
    return response;
  } catch {
    return error("Could not verify the selected models. Check Ollama and try again.", 503);
  }
}

export async function POST(request: NextRequest) {
  const rejected = checkRequest(request);
  if (rejected) return rejected;
  const parsed = inferenceInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return error("Choose a model and enter a prompt within the size limit.", 400);

  try {
    const deep = "profile" in parsed.data && parsed.data.profile === "deep";
    const value = request.cookies.get(profileCookie)?.value;
    const profiles = deep ? await availableProfiles(value, request.signal) : readProfiles(value);
    const result = await runLocal(parsed.data, profiles, request.signal);
    if (!result) return error("Choose an installed local text model. Refresh the list and try again.", 400);
    return Response.json(result);
  } catch (cause) {
    return inferenceError(request, cause);
  }
}
