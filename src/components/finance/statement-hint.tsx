"use client";

import { useState, useTransition } from "react";
import { identifyStatement } from "@/app/import/assistant-actions";
import type { StatementAccountMatch } from "@/lib/finance/statement-account-match";
import { Button } from "@/components/ui/button";

const labels = { credit_card: "Credit card", bank_account: "Bank account", unknown: "Unknown statement type" };

export function StatementHint({ file, onAccount }: { file: File; onAccount: (match: StatementAccountMatch) => void }) {
  const [pending, run] = useTransition();
  const [hint, setHint] = useState("");
  const [account, setAccount] = useState<StatementAccountMatch>();

  function identify() {
    setAccount(undefined);
    run(async () => {
      const form = new FormData();
      form.set("file", file);
      try {
        const response = await identifyStatement(form);
        if (!("result" in response)) return setHint(response.error);
        const { type, issuer } = response.result;
        setAccount("account" in response ? response.account : undefined);
        setHint([issuer, labels[type], type === "bank_account" && "Use a CSV or Excel export for bank statements."].filter(Boolean).join(" · "));
      } catch {
        setHint("Check the statement manually.");
      }
    });
  }

  return (
    <div className="mt-2 space-y-1">
      <Button type="button" variant="outline" size="sm" disabled={pending} onClick={identify}>
        {pending ? "Reading heading…" : "Identify PDF with local AI"}
      </Button>
      <p className="text-xs text-muted-foreground">Uses up to 20 lines from page one with digits hidden. Check the account before uploading.</p>
      {hint && <p role="status" className="break-words font-medium">{hint}</p>}
      {account && <Button type="button" variant="outline" size="sm" onClick={() => onAccount(account)}>
        Use suggested card
      </Button>}
    </div>
  );
}
