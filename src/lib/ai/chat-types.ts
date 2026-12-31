import { z } from "zod";

export const chatModel = "gemma4:12b";
export const maxChatQuestion = 1200;
export const maxChatHistory = 6;
export const maxHistoryMessage = 440;
export const maxReviewRows = 25;

export const chatMonth = z.string().regex(/^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/);
export const chatScope = z.object({ month: chatMonth, view: z.enum(["month", "year"]) }).strict();
export type ChatScope = z.infer<typeof chatScope>;

export const chatInput = z.object({
  scope: chatScope,
  question: z.string().trim().min(1).max(maxChatQuestion),
  history: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string().trim().min(1).max(maxHistoryMessage)
  }).strict()).max(maxChatHistory)
}).strict();

export type ChatInput = z.infer<typeof chatInput>;

export type ChatEvidence = {
  title: string;
  detail?: string;
  columns: string[];
  rows: string[][];
  source: {
    label: string;
    pathname: "/dashboard" | "/transactions";
    query: Record<string, string>;
  };
};

export type CategoryPreview = {
  token: string;
  category: string;
  rows: { id: string; label: string; date: string; account: string; category: string; amount: number }[];
  match: string;
  more: boolean;
};

export type ChatReply = {
  message: string;
  evidence?: ChatEvidence;
  additionalEvidence?: ChatEvidence[];
  preview?: CategoryPreview;
};

export const chatStreamType = "application/x-ndjson";

export type ChatModelStats = {
  loadMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  promptMs?: number;
  generationMs?: number;
  tokensPerSecond?: number;
};

export type ChatProgress =
  | { type: "stage"; label: string }
  | { type: "stats"; stats: ChatModelStats };

export type ChatUpdate = ChatProgress & { elapsedMs: number };

export type ChatStreamEvent = ChatUpdate
  | { type: "result"; reply: ChatReply; elapsedMs: number }
  | { type: "error"; message: string; elapsedMs: number };
