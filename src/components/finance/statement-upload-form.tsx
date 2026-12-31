"use client";

import { useRef, useState } from "react";
import type { Route } from "next";
import { useRouter } from "next/navigation";

import { suggestStatementAccountAction, uploadBatchStatementAction } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { maxStatementBytes, statementFileType, type StatementAccount } from "@/lib/finance/statement-account-match";

import { StatementHint } from "./statement-hint";

type Entry = {
  key: number;
  file: File;
  accountId: string;
  reason?: string;
  checking: boolean;
  error?: string;
  needsPassword?: boolean;
  password?: string;
  importId?: string;
};

type UploadAccount = Omit<StatementAccount, "institution">;

function accepts(account: UploadAccount, file: File) {
  return statementFileType(file.name) !== "pdf" || account.type === "credit_card";
}

function fileError(file: File) {
  if (!statementFileType(file.name)) return "Choose a CSV, Excel, or supported credit-card PDF.";
  if (!file.size) return "This file is empty.";
  if (file.size > maxStatementBytes) return "This file exceeds the per-file upload limit of about 10 MB.";
}

export function StatementUploadForm({ accounts, month, initialAccountId = "" }: {
  accounts: UploadAccount[];
  month: string;
  initialAccountId?: string;
}) {
  const router = useRouter();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [override, setOverride] = useState<{ initial: string; id: string }>();
  const defaultAccount = override?.initial === initialAccountId ? override.id : initialAccountId;
  const setDefaultAccount = (id: string) => setOverride({ initial: initialAccountId, id });
  const [uploading, setUploading] = useState(false);
  const sequence = useRef(0);
  const batch = useRef<string | undefined>(undefined);

  function update(key: number, change: (entry: Entry) => Entry) {
    setEntries((current) => current.map((entry) => entry.key === key ? change(entry) : entry));
  }

  async function addFiles(files: File[]) {
    const preferred = accounts.find(({ id }) => id === defaultAccount);
    const added = files.map((file): Entry => {
      const error = fileError(file);
      const accountId = preferred && accepts(preferred, file) ? preferred.id : "";
      return { key: ++sequence.current, file, accountId, checking: !error && !accountId, error };
    });
    setEntries((current) => [...current, ...added]);

    for (const entry of added) {
      if (!entry.checking) continue;
      const form = new FormData();
      form.set("file", entry.file);
      const suggestion = await suggestStatementAccountAction(form).catch(() => undefined);
      update(entry.key, (current) => current.checking ? {
        ...current, checking: false, accountId: suggestion?.accountId ?? "", reason: suggestion?.reason
      } : current);
    }
  }

  function applyToAll(id: string) {
    setDefaultAccount(id);
    const account = accounts.find((item) => item.id === id);
    if (!account) return;
    setEntries((current) => current.map((entry) => entry.importId || !accepts(account, entry.file) ? entry : {
      ...entry, accountId: id, reason: undefined, checking: false, error: fileError(entry.file)
    }));
  }

  async function upload() {
    if (uploading) return;
    setUploading(true);
    const batchId = batch.current ??= crypto.randomUUID();
    let failed = false;
    try {
      for (const entry of entries) {
        if (entry.importId) continue;
        const form = new FormData();
        form.set("batchId", batchId);
        form.set("entry", String(entry.key));
        form.set("file", entry.file);
        form.set("sourceAccountId", entry.accountId);
        if (entry.password) form.set("statementPassword", entry.password);
        const result = await uploadBatchStatementAction(form).catch(() => ({ error: "Upload failed. Try again." }));
        if (result.error) {
          failed = true;
          update(entry.key, (current) => ({
            ...current, password: undefined, needsPassword: current.needsPassword || ("needsPassword" in result && result.needsPassword),
            error: result.error
          }));
        } else if ("id" in result) {
          update(entry.key, (current) => ({ ...current, password: undefined, needsPassword: false, importId: result.id, error: undefined }));
        }
      }
      if (!failed) {
        setEntries([]);
        batch.current = undefined;
        router.push((`/import?${new URLSearchParams({ batch: batchId, month })}`) as Route);
      }
    } finally {
      setUploading(false);
    }
  }

  function accountOptions(file?: File) {
    return accounts.filter((account) => !file || accepts(account, file)).map((account) => (
      <option key={account.id} value={account.id}>{account.name}{account.last4 ? ` · ending ${account.last4}` : ""}</option>
    ));
  }

  const remaining = entries.filter((entry) => !entry.importId);
  const ready = remaining.length > 0 && remaining.every((entry) => entry.accountId && !fileError(entry.file) && (!entry.needsPassword || entry.password));
  const uploaded = entries.filter((entry) => entry.importId).length;

  return (
    <div className="space-y-4">
      <label className="block space-y-2 rounded-md border border-dashed p-4"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          if (!uploading) void addFiles(Array.from(event.dataTransfer.files));
        }}>
        <span className="text-sm font-medium">Drop statements here or choose files{defaultAccount && ` for ${accounts.find(({ id }) => id === defaultAccount)?.name}`}</span>
        <Input accept=".csv,.xlsx,.xls,.pdf" multiple type="file" disabled={uploading} onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          void addFiles(files);
        }} />
      </label>
      {entries.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" disabled={!ready || uploading} onClick={() => void upload()}>
              {uploading ? "Uploading statements…" : "Upload and review"}
            </Button>
            {uploaded > 0 && <Button type="button" variant="outline" disabled={uploading}
              onClick={() => router.push((`/import?${new URLSearchParams({ batch: batch.current!, month })}`) as Route)}>
              Review {uploaded} uploaded
            </Button>}
          </div>
          {entries.length > 1 && (
            <div className="flex max-w-lg items-end gap-2">
              <label className="min-w-0 flex-1 space-y-2 text-sm">
                <span className="font-medium">Use one account for all compatible files</span>
                <Select value={defaultAccount} disabled={uploading} onChange={(event) => setDefaultAccount(event.target.value)}>
                  <option value="">Choose an account</option>
                  {accountOptions()}
                </Select>
              </label>
              <Button type="button" variant="outline" disabled={!defaultAccount || uploading} onClick={() => applyToAll(defaultAccount)}>
                Apply to all
              </Button>
            </div>
          )}
          <ul className="divide-y rounded-md border">
            {entries.map((entry) => (
              <li key={entry.key} className="grid items-center gap-2 p-3 sm:grid-cols-[1fr_1fr_auto]">
                <div className="min-w-0 text-sm">
                  <p className="break-all font-medium">{entry.file.name}</p>
                  {entry.error && <p role="alert" className="text-destructive">{entry.error}</p>}
                  {entry.needsPassword && <label className="mt-2 block max-w-xs space-y-1">
                    <span>Password for {entry.file.name}</span>
                    <Input type="password" autoComplete="off" value={entry.password ?? ""} disabled={uploading}
                      onChange={(event) => {
                        const password = event.target.value;
                        update(entry.key, (current) => ({ ...current, password }));
                      }} />
                  </label>}
                  {entry.checking && <p className="text-muted-foreground">Checking for an account match…</p>}
                  {entry.reason && <p className="text-muted-foreground">Suggested · {entry.reason}</p>}
                  {!entry.importId && !entry.needsPassword && !uploading && !fileError(entry.file) && statementFileType(entry.file.name) === "pdf" && <StatementHint file={entry.file} onAccount={({ accountId, reason }) =>
                    update(entry.key, current => ({ ...current, accountId, reason, checking: false }))} />}
                  {entry.importId && <p className="text-muted-foreground">Uploaded</p>}
                </div>
                <Select aria-label={`Account for ${entry.file.name}`} value={entry.accountId}
                  disabled={uploading || !!fileError(entry.file) || !!entry.importId}
                  onChange={(event) => {
                    const accountId = event.target.value;
                    update(entry.key, (current) => ({ ...current, accountId, checking: false, reason: undefined, error: fileError(current.file) }));
                  }}>
                  <option value="">{statementFileType(entry.file.name) === "pdf" ? "Choose a credit card" : "Choose an account"}</option>
                  {accountOptions(entry.file)}
                </Select>
                <Button type="button" size="sm" variant="ghost" disabled={uploading || !!entry.importId}
                  aria-label={`Remove ${entry.file.name}`} onClick={() => setEntries((current) => current.filter((item) => item.key !== entry.key))}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
