import type { Metadata } from "next";
import { cookies } from "next/headers";

import "./globals.css";

export const metadata: Metadata = {
  title: "Finanx",
  description: "Monthly finances from your bank and credit-card statements.",
  icons: { icon: { url: "/finanx-mark.svg", type: "image/svg+xml" } }
};

export const dynamic = "force-dynamic";

export default async function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  const dark = (await cookies()).get("finanx-theme")?.value === "dark";
  return (
    <html lang="en" className={dark ? "dark" : undefined}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
