import { AppShell } from "@/components/layout/app-shell";
import { resolveImportMonth } from "@/lib/finance/import-coverage";
import { getMonthOptions } from "@/lib/finance/queries";

import { Chat } from "./chat";

export default async function ChatPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const params = await searchParams;
  const { current, selected } = resolveImportMonth(params.month);
  const months = await getMonthOptions({ selected, current });

  return (
    <AppShell pathname="/chat">
      <Chat months={months} initialMonth={selected} />
    </AppShell>
  );
}
