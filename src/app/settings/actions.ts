"use server";

import { cookies } from "next/headers";

export async function setTheme(formData: FormData) {
  const theme = formData.get("theme");
  if (theme !== "light" && theme !== "dark") return;
  (await cookies()).set("finanx-theme", theme, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365
  });
}
