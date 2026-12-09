import { parseInspectedBlocks } from "../autosave";

export type SpellLanguage = "es" | "en" | "es+en";

export interface SpellSuggestion {
  term: string;
  distance: number;
  count: number;
}

export interface SpellIssue {
  word: string;
  normalized: string;
  occurrences: number;
  context: string;
  suggestions: SpellSuggestion[];
}

const PERSONAL_DICT_KEY = "tyhco.spellcheck.personal.v1";
const MAX_EDIT_DISTANCE = 2;
const PREFIX_LENGTH = 7;

const SINGLE_LETTER_VALID = new Set(["a", "e", "o", "u", "y", "i"]);

function damerauLevenshtein(a: string, b: string, maxDist: number): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > maxDist) return maxDist + 1;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + cost);
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist && i < m && i < n) {
      // Safe loose check; continue for transposition accuracy unless far past threshold
      if (rowMin > maxDist + 1) return maxDist + 1;
    }
  }
  return dp[m][n];
}

function generateDeletes(word: string, editDistance: number, result: Set<string>): void {
  if (word.length <= 1) return;
  for (let i = 0; i < word.length; i++) {
    const del = word.slice(0, i) + word.slice(i + 1);
    if (!result.has(del)) {
      result.add(del);
      if (editDistance < MAX_EDIT_DISTANCE) {
        generateDeletes(del, editDistance + 1, result);
      }
    }
  }
}

class SymSpellIndex {
  private words = new Map<string, number>();
  private deletes = new Map<string, string[]>();
  private maxWordLen = 0;

  get size(): number {
    return this.words.size;
  }

  addWord(term: string, count: number): void {
    const clean = term.trim().toLowerCase();
    if (!clean) return;
    const prev = this.words.get(clean);
    if (prev !== undefined) {
      if (count > prev) this.words.set(clean, count);
      return;
    }
    this.words.set(clean, count);
    if (clean.length > this.maxWordLen) this.maxWordLen = clean.length;

    const prefix = clean.length > PREFIX_LENGTH ? clean.slice(0, PREFIX_LENGTH) : clean;
    const delSet = new Set<string>();
    generateDeletes(prefix, 1, delSet);
    for (const del of delSet) {
      let bucket = this.deletes.get(del);
      if (!bucket) {
        bucket = [clean];
        this.deletes.set(del, bucket);
      } else {
        bucket.push(clean);
      }
    }
  }

  has(term: string): boolean {
    return this.words.has(term.toLowerCase());
  }

  lookup(input: string, maxResults = 5): SpellSuggestion[] {
    const query = input.toLowerCase();
    if (this.words.has(query)) {
      return [{ term: query, distance: 0, count: this.words.get(query) ?? 1 }];
    }
    if (query.length - MAX_EDIT_DISTANCE > this.maxWordLen) return [];

    const candidates = new Set<string>();
    const consideredSuggestions = new Set<string>();
    const results: SpellSuggestion[] = [];

    const queue: string[] = [
      query.length > PREFIX_LENGTH ? query.slice(0, PREFIX_LENGTH) : query,
    ];
    const consideredDeletes = new Set<string>(queue);

    while (queue.length > 0) {
      const candidate = queue.shift()!;
      const dictHits = this.deletes.get(candidate);
      if (dictHits) {
        for (const suggestion of dictHits) {
          if (consideredSuggestions.has(suggestion)) continue;
          consideredSuggestions.add(suggestion);

          if (Math.abs(suggestion.length - query.length) > MAX_EDIT_DISTANCE) continue;
          const dist = damerauLevenshtein(query, suggestion, MAX_EDIT_DISTANCE);
          if (dist <= MAX_EDIT_DISTANCE) {
            results.push({
              term: suggestion,
              distance: dist,
              count: this.words.get(suggestion) ?? 1,
            });
          }
        }
      }

      if (query.length - candidate.length < MAX_EDIT_DISTANCE && candidate.length > 1) {
        for (let i = 0; i < candidate.length; i++) {
          const nextDel = candidate.slice(0, i) + candidate.slice(i + 1);
          if (!consideredDeletes.has(nextDel)) {
            consideredDeletes.add(nextDel);
            queue.push(nextDel);
          }
        }
      }
    }

    // Also inspect direct edit distance 0/1 prefix overlaps stored as keys
    const directHits = this.deletes.get(query);
    if (directHits) {
      for (const s of directHits) {
        if (!consideredSuggestions.has(s)) {
          candidates.add(s);
        }
      }
    }
    for (const s of candidates) {
      const dist = damerauLevenshtein(query, s, MAX_EDIT_DISTANCE);
      if (dist <= MAX_EDIT_DISTANCE) {
        results.push({ term: s, distance: dist, count: this.words.get(s) ?? 1 });
      }
    }

    results.sort((a, b) => a.distance - b.distance || b.count - a.count || a.term.localeCompare(b.term));
    return results.slice(0, maxResults);
  }
}

const loadedDicts = new Map<"es" | "en", SymSpellIndex>();
const loadingPromises = new Map<"es" | "en", Promise<SymSpellIndex>>();

async function yieldThread(): Promise<void> {
  await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
}

async function fetchAndIndexDictionary(lang: "es" | "en"): Promise<SymSpellIndex> {
  const index = new SymSpellIndex();
  const resp = await fetch(`/dictionaries/${lang}.txt`);
  if (!resp.ok) {
    throw new Error(`No se pudo cargar el diccionario local /dictionaries/${lang}.txt (${resp.status})`);
  }
  const raw = await resp.text();
  const lines = raw.split(/\r?\n/);

  const CHUNK_SIZE = 4500;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line) {
      const sep = line.indexOf(" ");
      if (sep > 0) {
        const word = line.slice(0, sep);
        const freq = Number(line.slice(sep + 1));
        index.addWord(word, Number.isFinite(freq) ? freq : 1);
      } else {
        index.addWord(line, 1);
      }
    }
    if (i > 0 && i % CHUNK_SIZE === 0) {
      await yieldThread();
    }
  }

  loadedDicts.set(lang, index);
  return index;
}

export async function ensureDictionaryLoaded(lang: SpellLanguage): Promise<void> {
  const targets: Array<"es" | "en"> = lang === "es+en" ? ["es", "en"] : [lang];
  await Promise.all(
    targets.map((code) => {
      if (loadedDicts.has(code)) return Promise.resolve(loadedDicts.get(code)!);
      let pending = loadingPromises.get(code);
      if (!pending) {
        pending = fetchAndIndexDictionary(code).finally(() => {
          loadingPromises.delete(code);
        });
        loadingPromises.set(code, pending);
      }
      return pending;
    }),
  );
}

export function getLoadedDictionaryStats(): Record<"es" | "en", number> {
  return {
    es: loadedDicts.get("es")?.size ?? 0,
    en: loadedDicts.get("en")?.size ?? 0,
  };
}

export function getPersonalDictionary(): string[] {
  if (typeof window === "undefined") return [];
  const raw = window.localStorage.getItem(PERSONAL_DICT_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((w) => String(w).trim().toLowerCase()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

export function addToPersonalDictionary(word: string): string[] {
  const clean = word.trim().toLowerCase();
  if (!clean) return getPersonalDictionary();
  const list = getPersonalDictionary();
  if (!list.includes(clean)) {
    list.push(clean);
    list.sort((a, b) => a.localeCompare(b));
    if (typeof window !== "undefined") {
      window.localStorage.setItem(PERSONAL_DICT_KEY, JSON.stringify(list));
    }
  }
  return list;
}

export function removeFromPersonalDictionary(word: string): string[] {
  const clean = word.trim().toLowerCase();
  const next = getPersonalDictionary().filter((w) => w !== clean);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(PERSONAL_DICT_KEY, JSON.stringify(next));
  }
  return next;
}

function matchCase(original: string, suggestion: string): string {
  if (!original) return suggestion;
  if (original === original.toUpperCase() && original !== original.toLowerCase()) {
    return suggestion.toUpperCase();
  }
  if (
    original[0] === original[0].toUpperCase() &&
    original[0] !== original[0].toLowerCase()
  ) {
    return suggestion.charAt(0).toUpperCase() + suggestion.slice(1);
  }
  return suggestion;
}

function isKnownWord(normalized: string, lang: SpellLanguage, personalSet: Set<string>): boolean {
  if (normalized.length <= 1) return SINGLE_LETTER_VALID.has(normalized);
  if (personalSet.has(normalized)) return true;
  const targets: Array<"es" | "en"> = lang === "es+en" ? ["es", "en"] : [lang];
  return targets.some((code) => loadedDicts.get(code)?.has(normalized));
}

function lookupAcrossLanguages(
  original: string,
  normalized: string,
  lang: SpellLanguage,
): SpellSuggestion[] {
  const targets: Array<"es" | "en"> = lang === "es+en" ? ["es", "en"] : [lang];
  const merged: SpellSuggestion[] = [];
  for (const code of targets) {
    const idx = loadedDicts.get(code);
    if (!idx) continue;
    for (const s of idx.lookup(normalized, 5)) {
      merged.push({
        term: matchCase(original, s.term),
        distance: s.distance,
        count: s.count,
      });
    }
  }
  const dedup = new Map<string, SpellSuggestion>();
  for (const s of merged) {
    const key = s.term.toLowerCase();
    const prev = dedup.get(key);
    if (!prev || s.distance < prev.distance || (s.distance === prev.distance && s.count > prev.count)) {
      dedup.set(key, s);
    }
  }
  return Array.from(dedup.values())
    .sort((a, b) => a.distance - b.distance || b.count - a.count)
    .slice(0, 5);
}

const WORD_REGEX = /[\p{L}]+(?:['’-][\p{L}]+)*/gu;
const URL_OR_EMAIL_REGEX = /(https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+)/giu;

export async function checkDocumentSpelling(
  docInspect: unknown,
  lang: SpellLanguage,
  ignoredWords: Set<string>,
): Promise<SpellIssue[]> {
  await ensureDictionaryLoaded(lang);

  const personalSet = new Set(getPersonalDictionary());
  const blocks = parseInspectedBlocks(docInspect);
  const textRuns: string[] = [];

  for (const b of blocks) {
    if (b.type === "paragraph") {
      if (b.text.trim()) textRuns.push(b.text);
    } else if (b.type === "table") {
      for (const row of b.cells) {
        for (const cell of row) {
          if (cell.trim()) textRuns.push(cell);
        }
      }
    }
  }

  const issues = new Map<
    string,
    { word: string; occurrences: number; context: string }
  >();

  for (const rawSegment of textRuns) {
    const cleanSegment = rawSegment.replace(URL_OR_EMAIL_REGEX, " ");
    for (const match of cleanSegment.matchAll(WORD_REGEX)) {
      const token = match[0];
      if (!token || token.length > 42) continue;
      // Ignore all-caps acronyms (e.g. WASM, TYHCO, PDF, API)
      if (token.length <= 6 && token === token.toUpperCase() && token !== token.toLowerCase()) {
        continue;
      }
      const norm = token.toLowerCase();
      if (ignoredWords.has(norm)) continue;
      if (isKnownWord(norm, lang, personalSet)) continue;

      const idx = match.index ?? 0;
      const ctxStart = Math.max(0, idx - 22);
      const ctxEnd = Math.min(cleanSegment.length, idx + token.length + 22);
      const snippet = cleanSegment.slice(ctxStart, ctxEnd).trim();

      const prev = issues.get(norm);
      if (prev) {
        prev.occurrences += 1;
      } else {
        issues.set(norm, { word: token, occurrences: 1, context: snippet });
      }
    }
  }

  const out: SpellIssue[] = [];
  for (const [normalized, info] of issues.entries()) {
    out.push({
      word: info.word,
      normalized,
      occurrences: info.occurrences,
      context: info.context,
      suggestions: lookupAcrossLanguages(info.word, normalized, lang),
    });
  }
  return out;
}
