import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { scoreTrial, summarizeTrials } from "@/lib/ai/benchmark-summary";
import { checkOutput, type Completion, type Prompt, type Sample } from "@/lib/ai/playground";

export type Trial = Prompt & {
  model: string;
  title: string;
  expected?: Sample["expected"];
  choices?: string[];
  result?: Completion;
  error?: string;
};

function duration(ms: number) {
  return ms < 1000 ? Math.round(ms) + " ms" : (ms / 1000).toFixed(2) + " s";
}

function Metrics({ items }: { items: (string | number)[][] }) {
  return (
    <dl className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Summary({ trials }: { trials: Trial[] }) {
  const summary = summarizeTrials(trials);
  const metrics = [
    ["Matched", summary.matched],
    ["Wrong", summary.wrong],
    ...(trials.some((trial) => trial.choices) ? [["Abstained", summary.abstained]] : []),
    ["Invalid", summary.invalid],
    ["Failed", summary.failed],
    ["Median excl. load", summary.medianMs === null ? "—" : duration(summary.medianMs)]
  ];
  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <h3 className="break-all font-semibold">{trials[0].model}</h3>
        <span className="text-muted-foreground">{summary.completed} of {trials.length} completed</span>
      </div>
      <Metrics items={metrics} />
    </Card>
  );
}

function Answer({ trial }: { trial: Trial }) {
  const { result, json, expected } = trial;
  if (!result) return <p className="text-sm text-destructive">{trial.error}</p>;
  const checked = json ? checkOutput(result.content) : null;
  const score = expected ? scoreTrial(trial) : null;
  const status = score ? score.label
    : result.truncated ? "Output limit reached"
    : !result.content ? "No text returned"
    : !checked ? null
    : checked.valid ? "Valid JSON" : "Invalid JSON";
  const metrics = [
    ["Total", duration(result.totalMs)],
    ["Load", duration(result.loadMs)],
    ["Tokens in / out", result.inputTokens + " / " + result.outputTokens],
    ["Tokens/s", result.tokensPerSecond?.toFixed(1) ?? "—"],
    ["Loaded size", result.loadedBytes ? (result.loadedBytes / 1e9).toFixed(2) + " GB" : "—"]
  ];
  return (
    <div className="space-y-3">
      {status && <Badge className={score?.outcome === "matched" || status === "Valid JSON" ? "bg-primary/10 text-primary" : "bg-accent"}>{status}</Badge>}
      <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-4 text-sm">{checked?.formatted ?? result.content}</pre>
      <Metrics items={metrics} />
      {checked && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Raw response</summary>
          <pre className="mt-2 whitespace-pre-wrap break-words">{result.content}</pre>
        </details>
      )}
    </div>
  );
}

export function Results({ runTitle, trials, running, onClear }: { runTitle: string; trials: Trial[]; running: boolean; onClear: () => void }) {
  const models = [...new Set(trials.map((trial) => trial.model))];
  const columns = models.length === 3 ? "grid gap-4 xl:grid-cols-3" : models.length === 2 ? "grid gap-4 xl:grid-cols-2" : "";
  const active = trials.find((trial) => !trial.error && !trial.result);
  return (
    <section className="space-y-4" aria-label="Results">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold">Results · {runTitle}</h2>
        <Button size="sm" variant="ghost" disabled={running} onClick={onClear}>Clear results</Button>
      </div>
      {trials[0]?.expected && (
        <div className="space-y-2">
          <div className={columns}>
            {models.map((model) => <Summary key={model} trials={trials.filter((trial) => trial.model === model)} />)}
          </div>
          {trials.some((trial) => trial.choices) && (
            <p className="text-xs text-muted-foreground">REVIEW counts as a match when expected and as an abstention when a category was expected.</p>
          )}
        </div>
      )}
      {trials.filter((trial) => trial.model === models[0]).map(({ title, prompt, expected }) => (
        <Card key={title}>
          <CardHeader>
            <CardTitle className="text-base">{title}</CardTitle>
            <details className="text-sm">
              <summary className="cursor-pointer text-muted-foreground">Sent prompt</summary>
              <pre className="mt-2 whitespace-pre-wrap break-words">{prompt}</pre>
            </details>
            {expected && <p className="break-words text-sm text-muted-foreground">Expected fields · <code>{JSON.stringify(expected)}</code></p>}
          </CardHeader>
          <CardContent className={columns}>
            {trials.filter((trial) => trial.title === title).map((trial) => (
              <div className="min-w-0 space-y-3 border-t pt-4" key={trial.model}>
                <h3 className="break-all font-semibold">{trial.model}</h3>
                {trial.result || trial.error ? <Answer trial={trial} /> : (
                  <p className="text-sm text-muted-foreground">{!running ? "Stopped" : active === trial ? "Running…" : "Waiting"}</p>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      ))}
      <p className="text-xs text-muted-foreground">Total includes load time. Loaded size is Ollama’s model memory estimate after generation. The first run may need to load weights.</p>
    </section>
  );
}
