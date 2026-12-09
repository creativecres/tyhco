import { listDrafts, loadDraft } from "./autosave";
import type { ModuleKind } from "./types";

export interface DocSearchHit {
  draftKey: string;
  sessionId: string;
  module: ModuleKind;
  title: string;
  updatedAt: string;
  contentFormat: string;
  snippet: string;
  score: number;
}

function makeSnippet(content: string, needle: string): string {
  const lower = content.toLowerCase();
  const idx = lower.indexOf(needle);
  if (idx < 0) return "";
  const start = Math.max(0, idx - 60);
  const end = Math.min(content.length, idx + needle.length + 120);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < content.length ? "…" : "";
  return `${prefix}${content.slice(start, end).replace(/\s+/g, " ").trim()}${suffix}`;
}

export async function searchDocuments(query: string, limit = 12): Promise<DocSearchHit[]> {
  const needle = query.trim().toLowerCase();
  if (needle.length < 3) return [];

  const summaries = await listDrafts();
  const hits: DocSearchHit[] = [];

  for (const summary of summaries) {
    const titleLower = (summary.title ?? "").toLowerCase();
    const titleIdx = titleLower.indexOf(needle);
    const draft = await loadDraft(summary.key);
    if (!draft) continue;

    const searchable =
      draft.contentFormat === "binary-base64" ? "" : draft.content;
    const contentIdx = searchable ? searchable.toLowerCase().indexOf(needle) : -1;

    if (titleIdx < 0 && contentIdx < 0) continue;

    hits.push({
      draftKey: summary.key,
      sessionId: summary.sessionId,
      module: draft.module,
      title: draft.title,
      updatedAt: draft.updatedAt,
      contentFormat: draft.contentFormat,
      snippet: contentIdx >= 0 ? makeSnippet(searchable, needle) : "",
      score: (titleIdx >= 0 ? 100 : 0) + (titleIdx === 0 ? 20 : 0) + (contentIdx >= 0 ? 10 : 0),
    });
  }

  hits.sort((a, b) => b.score - a.score || b.updatedAt.localeCompare(a.updatedAt));
  return hits.slice(0, limit);
}
