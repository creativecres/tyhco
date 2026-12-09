import type {
  BiAggregation,
  BiColumn,
  BiFieldType,
  BiFilterRule,
  BiMeasure,
  BiPage,
  BiRelationship,
  BiTable,
  BiThemeId,
  BiValueFormat,
  BiVisual,
  ColibriProject,
  ColibriRecentMeta,
  CrossFilterState,
} from "./colibriTypes";

export interface BiThemeSpec {
  id: BiThemeId;
  name: string;
  colors: string[];
}

export const BI_THEMES: ReadonlyArray<BiThemeSpec> = [
  {
    id: "tyhco-colibri",
    name: "Colibrí Violeta",
    colors: ["#9D4EDD", "#00A8FF", "#00E599", "#FFB000", "#FF5A36", "#C77DFF"],
  },
  {
    id: "tyhco-spectral",
    name: "Tyhco Espectral",
    colors: ["#00A8FF", "#00E599", "#FFB000", "#FF5A36", "#9D4EDD", "#14B8A6"],
  },
  {
    id: "nocturne-violet",
    name: "Amatista Profunda",
    colors: ["#B565F2", "#7B2CBF", "#38BDF8", "#34D399", "#F59E0B", "#FB7185"],
  },
  {
    id: "emerald-pulse",
    name: "Bosque Esmeralda",
    colors: ["#059669", "#10B981", "#0EA5E9", "#9D4EDD", "#84CC16", "#14B8A6"],
  },
  {
    id: "amber-grid",
    name: "Ámbar Retro",
    colors: ["#FFB000", "#FF5A36", "#9D4EDD", "#00A8FF", "#D97706", "#059669"],
  },
  {
    id: "studio-mono",
    name: "Tinta & Acero",
    colors: ["#14171F", "#556075", "#9D4EDD", "#00A8FF", "#94A3B8", "#384152"],
  },
];

export function getBiTheme(themeId: BiThemeId): BiThemeSpec {
  return BI_THEMES.find((t) => t.id === themeId) ?? BI_THEMES[0];
}

export function formatBiValue(value: number | string | boolean | null | undefined, format: BiValueFormat = "number"): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Sí" : "No";
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return String(value);

  if (format === "currency") {
    if (Math.abs(num) >= 1_000_000) {
      return `₡ ${(num / 1_000_000).toLocaleString("es-CR", { maximumFractionDigits: 2 })}M`;
    }
    return `₡ ${Math.round(num).toLocaleString("es-CR")}`;
  }
  if (format === "percent") {
    const pct = Math.abs(num) <= 2 ? num * 100 : num;
    return `${pct.toLocaleString("es-CR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  }
  if (format === "compact") {
    if (Math.abs(num) >= 1_000_000) {
      return `${(num / 1_000_000).toLocaleString("es-CR", { maximumFractionDigits: 2 })}M`;
    }
    if (Math.abs(num) >= 10_000) {
      return `${(num / 1_000).toLocaleString("es-CR", { maximumFractionDigits: 1 })}K`;
    }
    return num.toLocaleString("es-CR", { maximumFractionDigits: 2 });
  }
  return num.toLocaleString("es-CR", { maximumFractionDigits: 2 });
}

export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

// ---------------------------------------------------------------------------
// Type Inference & Local Importers (CSV, JSON, Hormiga Matrix)
// ---------------------------------------------------------------------------

function coerceCellValue(raw: unknown): string | number | boolean | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (typeof raw === "boolean") return raw;
  const s = String(raw).trim();
  if (!s) return null;
  if (/^(true|verdadero)$/i.test(s)) return true;
  if (/^(false|falso)$/i.test(s)) return false;
  const normalizedNum = s.replace(/[₡$,\s]/g, "");
  if (/^-?\d+(\.\d+)?$/.test(normalizedNum)) {
    const n = Number(normalizedNum);
    if (Number.isFinite(n)) return n;
  }
  return s;
}

export function inferColumnType(values: Array<string | number | boolean | null | undefined>): BiFieldType {
  const nonEmpty = values.filter((v) => v !== null && v !== undefined && v !== "");
  if (nonEmpty.length === 0) return "text";
  if (nonEmpty.every((v) => typeof v === "boolean")) return "boolean";
  if (nonEmpty.every((v) => typeof v === "number" && Number.isFinite(v))) return "number";
  if (
    nonEmpty.every(
      (v) =>
        typeof v === "string" &&
        (/^\d{4}-\d{2}-\d{2}/.test(v) || /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(v)),
    )
  ) {
    return "date";
  }
  return "text";
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseCsvToTable(
  name: string,
  csvText: string,
  indexHint = 0,
): BiTable {
  const lines = csvText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) {
    throw new Error("El texto CSV está vacío.");
  }
  const headerLine = lines[0];
  const commaCount = (headerLine.match(/,/g) ?? []).length;
  const semiCount = (headerLine.match(/;/g) ?? []).length;
  const tabCount = (headerLine.match(/\t/g) ?? []).length;
  const delimiter = tabCount > commaCount && tabCount >= semiCount ? "\t" : semiCount > commaCount ? ";" : ",";

  const rawHeaders = splitCsvLine(headerLine, delimiter).map((h, idx) => h || `Columna_${idx + 1}`);
  const rows: BiTable["rows"] = [];

  for (let r = 1; r < lines.length; r += 1) {
    const cells = splitCsvLine(lines[r], delimiter);
    const row: BiTable["rows"][number] = {};
    let hasValue = false;
    for (let c = 0; c < rawHeaders.length; c += 1) {
      const val = coerceCellValue(cells[c] ?? "");
      if (val !== null && val !== "") hasValue = true;
      row[rawHeaders[c]] = val;
    }
    if (hasValue) rows.push(row);
  }

  const columns: BiColumn[] = rawHeaders.map((col) => ({
    name: col,
    type: inferColumnType(rows.map((r) => r[col])),
  }));

  return {
    id: uid("tbl"),
    name: name.trim() || "Tabla_CSV",
    sourceLabel: "CSV local",
    columns,
    rows,
    modelPos: { x: 48 + (indexHint % 3) * 290, y: 48 + Math.floor(indexHint / 3) * 240 },
  };
}

export function parseJsonToTable(
  name: string,
  jsonText: string,
  indexHint = 0,
): BiTable {
  const parsed = JSON.parse(jsonText) as unknown;
  const arr = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as Record<string, unknown>).rows)
      ? ((parsed as Record<string, unknown>).rows as unknown[])
      : parsed && typeof parsed === "object" && Array.isArray((parsed as Record<string, unknown>).data)
        ? ((parsed as Record<string, unknown>).data as unknown[])
        : null;

  if (!arr || arr.length === 0) {
    throw new Error("El archivo JSON debe contener un arreglo de objetos con registros.");
  }

  const keySet = new Set<string>();
  const objectRows: Array<Record<string, unknown>> = [];
  for (const item of arr) {
    if (item && typeof item === "object" && !Array.isArray(item)) {
      const rec = item as Record<string, unknown>;
      Object.keys(rec).forEach((k) => keySet.add(k));
      objectRows.push(rec);
    }
  }
  const headers = Array.from(keySet);
  if (headers.length === 0) {
    throw new Error("No se encontraron columnas en los objetos del JSON.");
  }

  const rows: BiTable["rows"] = objectRows.map((rec) => {
    const out: BiTable["rows"][number] = {};
    for (const h of headers) {
      out[h] = coerceCellValue(rec[h]);
    }
    return out;
  });

  const columns: BiColumn[] = headers.map((col) => ({
    name: col,
    type: inferColumnType(rows.map((r) => r[col])),
  }));

  return {
    id: uid("tbl"),
    name: name.trim() || "Tabla_JSON",
    sourceLabel: "JSON local",
    columns,
    rows,
    modelPos: { x: 48 + (indexHint % 3) * 290, y: 48 + Math.floor(indexHint / 3) * 240 },
  };
}

export function parseMatrixToTable(
  name: string,
  values: unknown[][],
  sourceLabel = "Hormiga en vivo",
  indexHint = 0,
): BiTable {
  const cleanRows = values.filter((r) => Array.isArray(r) && r.some((v) => v !== null && v !== undefined && String(v).trim() !== ""));
  if (cleanRows.length < 2) {
    throw new Error("La hoja de Hormiga requiere al menos una fila de encabezados y una de datos.");
  }
  const headers = cleanRows[0].map((cell, idx) => String(cell ?? "").trim() || `Col_${idx + 1}`);
  const rows: BiTable["rows"] = [];
  for (let i = 1; i < cleanRows.length; i += 1) {
    const src = cleanRows[i];
    const row: BiTable["rows"][number] = {};
    let anyVal = false;
    for (let c = 0; c < headers.length; c += 1) {
      const val = coerceCellValue(src[c]);
      if (val !== null && val !== "") anyVal = true;
      row[headers[c]] = val;
    }
    if (anyVal) rows.push(row);
  }
  const columns: BiColumn[] = headers.map((col) => ({
    name: col,
    type: inferColumnType(rows.map((r) => r[col])),
  }));
  return {
    id: uid("tbl"),
    name: name.trim() || "Hoja_Hormiga",
    sourceLabel,
    columns,
    rows,
    modelPos: { x: 48 + (indexHint % 3) * 290, y: 48 + Math.floor(indexHint / 3) * 240 },
  };
}

// ---------------------------------------------------------------------------
// Deterministic Safe Formula & Measure Parser (Zero eval / Zero AI)
// ---------------------------------------------------------------------------

type Token =
  | { kind: "num"; value: number }
  | { kind: "str"; value: string }
  | { kind: "ident"; value: string }
  | { kind: "ref"; table?: string; col: string }
  | { kind: "op"; value: string }
  | { kind: "paren"; value: "(" | ")" }
  | { kind: "comma" };

function tokenizeFormula(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const s = input.trim().replace(/^=\s*/, "");

  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === "(" || ch === ")") {
      tokens.push({ kind: "paren", value: ch });
      i += 1;
      continue;
    }
    if (ch === ",") {
      tokens.push({ kind: "comma" });
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i += 1;
      let val = "";
      while (i < s.length && s[i] !== quote) {
        val += s[i];
        i += 1;
      }
      if (i >= s.length) throw new Error("Cadena sin comilla de cierre.");
      i += 1;
      tokens.push({ kind: "str", value: val });
      continue;
    }
    if (ch === "[") {
      const end = s.indexOf("]", i + 1);
      if (end === -1) throw new Error("Falta ']' en referencia de columna.");
      const col = s.slice(i + 1, end).trim();
      tokens.push({ kind: "ref", col });
      i = end + 1;
      continue;
    }
    if (/\d/.test(ch) || (ch === "." && /\d/.test(s[i + 1] ?? ""))) {
      let numStr = "";
      while (i < s.length && /[\d.]/.test(s[i])) {
        numStr += s[i];
        i += 1;
      }
      const n = Number(numStr);
      if (!Number.isFinite(n)) throw new Error(`Número inválido: ${numStr}`);
      tokens.push({ kind: "num", value: n });
      continue;
    }
    const twoChar = s.slice(i, i + 2);
    if (twoChar === "<=" || twoChar === ">=" || twoChar === "<>" || twoChar === "!=") {
      tokens.push({ kind: "op", value: twoChar });
      i += 2;
      continue;
    }
    if ("+-*/=<>".includes(ch)) {
      tokens.push({ kind: "op", value: ch });
      i += 1;
      continue;
    }
    if (/[A-Za-zÀ-ÿ_]/.test(ch)) {
      let word = "";
      while (i < s.length && /[A-Za-zÀ-ÿ0-9_ ]/.test(s[i])) {
        if (s[i] === " " && s[i + 1] !== "[") break;
        word += s[i];
        i += 1;
      }
      word = word.trim();
      if (s[i] === "[") {
        const end = s.indexOf("]", i + 1);
        if (end === -1) throw new Error(`Falta ']' después de ${word}.`);
        const col = s.slice(i + 1, end).trim();
        tokens.push({ kind: "ref", table: word, col });
        i = end + 1;
      } else {
        tokens.push({ kind: "ident", value: word });
      }
      continue;
    }
    throw new Error(`Carácter no reconocido en expresión: '${ch}'`);
  }
  return tokens;
}

type ExprVal = string | number | boolean | null;

function asNum(v: ExprVal): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "string") {
    const n = Number(v.replace(/[₡$,\s]/g, ""));
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

class SafeExprEvaluator {
  private pos = 0;
  constructor(
    private tokens: Token[],
    private resolveRef: (table: string | undefined, col: string) => ExprVal,
    private callFn: (name: string, argsRaw: Token[][]) => ExprVal,
  ) {}

  evaluate(): ExprVal {
    if (this.tokens.length === 0) return null;
    const out = this.parseComparison();
    if (this.pos < this.tokens.length) {
      throw new Error("Sobran tokens al final de la fórmula.");
    }
    return out;
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private parseComparison(): ExprVal {
    let left = this.parseAddSub();
    while (true) {
      const t = this.peek();
      if (!t || t.kind !== "op" || !["=", "<>", "!=", ">", ">=", "<", "<="].includes(t.value)) {
        return left;
      }
      this.pos += 1;
      const right = this.parseAddSub();
      if (t.value === "=") {
        left = String(left ?? "").toLowerCase() === String(right ?? "").toLowerCase();
      } else if (t.value === "<>" || t.value === "!=") {
        left = String(left ?? "").toLowerCase() !== String(right ?? "").toLowerCase();
      } else if (t.value === ">") {
        left = asNum(left) > asNum(right);
      } else if (t.value === ">=") {
        left = asNum(left) >= asNum(right);
      } else if (t.value === "<") {
        left = asNum(left) < asNum(right);
      } else if (t.value === "<=") {
        left = asNum(left) <= asNum(right);
      }
    }
  }

  private parseAddSub(): ExprVal {
    let left = this.parseMulDiv();
    while (true) {
      const t = this.peek();
      if (!t || t.kind !== "op" || (t.value !== "+" && t.value !== "-")) return left;
      this.pos += 1;
      const right = this.parseMulDiv();
      left = t.value === "+" ? asNum(left) + asNum(right) : asNum(left) - asNum(right);
    }
  }

  private parseMulDiv(): ExprVal {
    let left = this.parseUnary();
    while (true) {
      const t = this.peek();
      if (!t || t.kind !== "op" || (t.value !== "*" && t.value !== "/")) return left;
      this.pos += 1;
      const right = this.parseUnary();
      if (t.value === "*") {
        left = asNum(left) * asNum(right);
      } else {
        const d = asNum(right);
        left = d === 0 ? 0 : asNum(left) / d;
      }
    }
  }

  private parseUnary(): ExprVal {
    const t = this.peek();
    if (t && t.kind === "op" && t.value === "-") {
      this.pos += 1;
      return -asNum(this.parseUnary());
    }
    return this.parsePrimary();
  }

  private parsePrimary(): ExprVal {
    const t = this.peek();
    if (!t) throw new Error("Expresión incompleta.");
    if (t.kind === "num") {
      this.pos += 1;
      return t.value;
    }
    if (t.kind === "str") {
      this.pos += 1;
      return t.value;
    }
    if (t.kind === "ref") {
      this.pos += 1;
      return this.resolveRef(t.table, t.col);
    }
    if (t.kind === "paren" && t.value === "(") {
      this.pos += 1;
      const v = this.parseComparison();
      const close = this.peek();
      if (!close || close.kind !== "paren" || close.value !== ")") {
        throw new Error("Falta paréntesis de cierre ')'.");
      }
      this.pos += 1;
      return v;
    }
    if (t.kind === "ident") {
      this.pos += 1;
      const upper = t.value.toUpperCase();
      const next = this.peek();
      if (next && next.kind === "paren" && next.value === "(") {
        this.pos += 1;
        const rawArgs: Token[][] = [];
        let cur: Token[] = [];
        let depth = 1;
        while (this.pos < this.tokens.length && depth > 0) {
          const curTok = this.tokens[this.pos];
          this.pos += 1;
          if (curTok.kind === "paren" && curTok.value === "(") {
            depth += 1;
            cur.push(curTok);
          } else if (curTok.kind === "paren" && curTok.value === ")") {
            depth -= 1;
            if (depth === 0) {
              if (cur.length > 0 || rawArgs.length > 0) rawArgs.push(cur);
            } else {
              cur.push(curTok);
            }
          } else if (curTok.kind === "comma" && depth === 1) {
            rawArgs.push(cur);
            cur = [];
          } else {
            cur.push(curTok);
          }
        }
        return this.callFn(upper, rawArgs);
      }
      if (upper === "TRUE" || upper === "VERDADERO") return true;
      if (upper === "FALSE" || upper === "FALSO") return false;
      return this.resolveRef(undefined, t.value);
    }
    throw new Error("Token inesperado en fórmula.");
  }
}

export function evaluateRowExpression(
  expr: string,
  row: Record<string, string | number | boolean | null>,
): ExprVal {
  const tokens = tokenizeFormula(expr);
  const evalSub = (subTokens: Token[]): ExprVal =>
    new SafeExprEvaluator(
      subTokens,
      (_tbl, col) => row[col] ?? null,
      (name, argsRaw) => {
        const vals = argsRaw.map((a) => evalSub(a));
        if (name === "IF" || name === "SI") {
          return vals[0] ? (vals[1] ?? null) : (vals[2] ?? null);
        }
        if (name === "ROUND" || name === "REDONDEAR") {
          const dec = Math.max(0, Math.min(8, Math.round(asNum(vals[1] ?? 0))));
          const factor = 10 ** dec;
          return Math.round(asNum(vals[0] ?? 0) * factor) / factor;
        }
        if (name === "ABS") return Math.abs(asNum(vals[0] ?? 0));
        if (name === "UPPER" || name === "MAYUS") return String(vals[0] ?? "").toUpperCase();
        if (name === "LOWER" || name === "MINUS") return String(vals[0] ?? "").toLowerCase();
        if (name === "LEN" || name === "LARGO") return String(vals[0] ?? "").length;
        if (name === "CONCAT") return vals.map((v) => String(v ?? "")).join("");
        if (name === "COALESCE") return vals.find((v) => v !== null && v !== "") ?? null;
        if (name === "DIVIDE") {
          const den = asNum(vals[1] ?? 0);
          return den === 0 ? (vals[2] ?? 0) : asNum(vals[0] ?? 0) / den;
        }
        throw new Error(`Función de fila desconocida: ${name}`);
      },
    ).evaluate();

  return evalSub(tokens);
}

export function aggregateNumericValues(
  values: Array<ExprVal | undefined>,
  agg: BiAggregation,
): number {
  if (agg === "count") {
    return values.filter((v) => v !== null && v !== undefined && v !== "").length;
  }
  if (agg === "distinct") {
    return new Set(values.filter((v) => v !== null && v !== undefined && v !== "").map(String)).size;
  }
  const nums = values
    .map((v) => (typeof v === "number" ? v : v === null || v === undefined || v === "" ? NaN : Number(v)))
    .filter((n) => Number.isFinite(n));
  if (nums.length === 0) return 0;
  if (agg === "sum") return nums.reduce((a, b) => a + b, 0);
  if (agg === "avg") return nums.reduce((a, b) => a + b, 0) / nums.length;
  if (agg === "min") return Math.min(...nums);
  if (agg === "max") return Math.max(...nums);
  return 0;
}

export function evaluateMeasureExpression(
  expression: string,
  project: ColibriProject,
  rowsByTableId: Map<string, BiTable["rows"]>,
  defaultTableId: string,
): number {
  const tokens = tokenizeFormula(expression);

  const evalSub = (subTokens: Token[]): ExprVal =>
    new SafeExprEvaluator(
      subTokens,
      (tableName, col) => {
        const tbl = tableName
          ? project.tables.find((t) => t.name.toLowerCase() === tableName.toLowerCase())
          : project.tables.find((t) => t.id === defaultTableId);
        if (!tbl) return 0;
        const rows = rowsByTableId.get(tbl.id) ?? tbl.rows;
        return aggregateNumericValues(rows.map((r) => r[col]), "sum");
      },
      (name, argsRaw) => {
        const aggMap: Record<string, BiAggregation> = {
          SUM: "sum",
          SUMA: "sum",
          AVG: "avg",
          AVERAGE: "avg",
          PROMEDIO: "avg",
          COUNT: "count",
          CONTAR: "count",
          DISTINCTCOUNT: "distinct",
          MIN: "min",
          MAX: "max",
        };
        if (name in aggMap) {
          const arg = argsRaw[0] ?? [];
          const refTok = arg.find((tok) => tok.kind === "ref") as
            | Extract<Token, { kind: "ref" }>
            | undefined;
          if (!refTok) {
            throw new Error(`${name}(...) requiere una referencia Tabla[Columna].`);
          }
          const tbl = refTok.table
            ? project.tables.find((t) => t.name.toLowerCase() === refTok.table!.toLowerCase())
            : project.tables.find((t) => t.id === defaultTableId);
          if (!tbl) return 0;
          const rows = rowsByTableId.get(tbl.id) ?? tbl.rows;
          return aggregateNumericValues(
            rows.map((r) => r[refTok.col]),
            aggMap[name],
          );
        }
        const vals = argsRaw.map((a) => evalSub(a));
        if (name === "DIVIDE") {
          const num = asNum(vals[0] ?? 0);
          const den = asNum(vals[1] ?? 0);
          return den === 0 ? asNum(vals[2] ?? 0) : num / den;
        }
        if (name === "ROUND" || name === "REDONDEAR") {
          const dec = Math.max(0, Math.min(8, Math.round(asNum(vals[1] ?? 0))));
          const factor = 10 ** dec;
          return Math.round(asNum(vals[0] ?? 0) * factor) / factor;
        }
        if (name === "ABS") return Math.abs(asNum(vals[0] ?? 0));
        if (name === "IF" || name === "SI") return vals[0] ? (vals[1] ?? 0) : (vals[2] ?? 0);
        throw new Error(`Función de medida no soportada: ${name}`);
      },
    ).evaluate();

  return asNum(evalSub(tokens));
}

// ---------------------------------------------------------------------------
// Filters, Relationships & Cross-Filtering Engine
// ---------------------------------------------------------------------------

function matchFilterRule(row: BiTable["rows"][number], rule: BiFilterRule): boolean {
  if (!rule.enabled) return true;
  const raw = row[rule.column];
  const strVal = String(raw ?? "").trim();
  if (rule.operator === "in") {
    if (rule.values.length === 0) return true;
    return rule.values.some((v) => v.toLowerCase() === strVal.toLowerCase());
  }
  if (rule.operator === "contains") {
    const q = (rule.values[0] ?? "").toLowerCase();
    return !q || strVal.toLowerCase().includes(q);
  }
  if (rule.operator === "eq") {
    const q = (rule.values[0] ?? "").toLowerCase();
    return !q || strVal.toLowerCase() === q;
  }
  if (rule.operator === "gt") {
    return typeof rule.numValue === "number" ? Number(raw) > rule.numValue : true;
  }
  if (rule.operator === "lt") {
    return typeof rule.numValue === "number" ? Number(raw) < rule.numValue : true;
  }
  return true;
}

export function getFilteredRows(
  project: ColibriProject,
  tableId: string,
  opts: {
    pageId?: string;
    visualId?: string;
    crossFilter: CrossFilterState | null;
    ignoreSelfCrossFilter?: boolean;
  },
): BiTable["rows"] {
  const table = project.tables.find((t) => t.id === tableId);
  if (!table) return [];

  const applicableRules = project.filters.filter((f) => {
    if (!f.enabled || f.tableId !== tableId) return false;
    if (f.scope === "report") return true;
    if (f.scope === "page") return f.pageId === opts.pageId;
    if (f.scope === "visual") return f.visualId === opts.visualId;
    return false;
  });

  // Also propagate page-level slicer rules where target visual is another visual
  const pageSlicerRules = project.filters.filter(
    (f) =>
      f.enabled &&
      f.scope === "page" &&
      f.pageId === opts.pageId &&
      f.visualId !== opts.visualId,
  );

  let rows = table.rows.filter((row) => applicableRules.every((rule) => matchFilterRule(row, rule)));

  // Propagate page filters coming from OTHER tables via active relationships
  for (const sRule of pageSlicerRules) {
    if (sRule.tableId === tableId) continue;
    const rel = project.relationships.find(
      (r) =>
        r.active &&
        ((r.fromTableId === tableId && r.toTableId === sRule.tableId) ||
          (r.toTableId === tableId && r.fromTableId === sRule.tableId)),
    );
    if (!rel) continue;
    const foreignTbl = project.tables.find((t) => t.id === sRule.tableId);
    if (!foreignTbl) continue;
    const localCol = rel.fromTableId === tableId ? rel.fromColumn : rel.toColumn;
    const foreignCol = rel.fromTableId === sRule.tableId ? rel.fromColumn : rel.toColumn;
    const allowedKeys = new Set(
      foreignTbl.rows
        .filter((r) => matchFilterRule(r, sRule))
        .map((r) => String(r[foreignCol] ?? "")),
    );
    rows = rows.filter((r) => allowedKeys.has(String(r[localCol] ?? "")));
  }

  // Apply live interactive Cross-Filter (either directly or 1-hop along relationships)
  const cf = opts.crossFilter;
  if (cf && !(opts.ignoreSelfCrossFilter && cf.visualId === opts.visualId)) {
    if (cf.tableId === tableId) {
      rows = rows.filter((r) => String(r[cf.column] ?? "Sin dato") === cf.value);
    } else {
      const rel = project.relationships.find(
        (r) =>
          r.active &&
          ((r.fromTableId === tableId && r.toTableId === cf.tableId) ||
            (r.toTableId === tableId && r.fromTableId === cf.tableId)),
      );
      if (rel) {
        const cfTable = project.tables.find((t) => t.id === cf.tableId);
        if (cfTable) {
          const localCol = rel.fromTableId === tableId ? rel.fromColumn : rel.toColumn;
          const cfKeyCol = rel.fromTableId === cf.tableId ? rel.fromColumn : rel.toColumn;
          const matchingKeys = new Set(
            cfTable.rows
              .filter((r) => String(r[cf.column] ?? "Sin dato") === cf.value)
              .map((r) => String(r[cfKeyCol] ?? "")),
          );
          rows = rows.filter((r) => matchingKeys.has(String(r[localCol] ?? "")));
        }
      }
    }
  }

  return rows;
}

export interface AggregatedSeries {
  name: string;
  values: number[];
}

export interface AggregatedVisualData {
  categories: string[];
  series: AggregatedSeries[];
  kpiValue: number;
  sparkline: number[];
  scatterPoints: Array<{ name: string; x: number; y: number }>;
  tableColumns: string[];
  tableRows: BiTable["rows"];
  rowCount: number;
  selectedCategory: string | null;
}

export function aggregateVisualData(
  project: ColibriProject,
  pageId: string,
  visual: BiVisual,
  crossFilter: CrossFilterState | null,
): AggregatedVisualData {
  const ignoreSelf = crossFilter?.visualId === visual.id && visual.kind !== "kpi" && visual.kind !== "table";
  const rows = getFilteredRows(project, visual.tableId, {
    pageId,
    visualId: visual.id,
    crossFilter,
    ignoreSelfCrossFilter: ignoreSelf,
  });

  const rowsByTable = new Map<string, BiTable["rows"]>();
  for (const t of project.tables) {
    rowsByTable.set(
      t.id,
      t.id === visual.tableId
        ? rows
        : getFilteredRows(project, t.id, { pageId, visualId: visual.id, crossFilter }),
    );
  }

  const measure = visual.measureId
    ? project.measures.find((m) => m.id === visual.measureId)
    : undefined;

  const evalMetric = (subsetRows: BiTable["rows"], colName?: string): number => {
    if (measure) {
      const localMap = new Map(rowsByTable);
      localMap.set(visual.tableId, subsetRows);
      return evaluateMeasureExpression(measure.expression, project, localMap, visual.tableId);
    }
    if (!colName) return subsetRows.length;
    return aggregateNumericValues(
      subsetRows.map((r) => r[colName]),
      visual.aggregation,
    );
  };

  const kpiValue = evalMetric(rows, visual.valueCol);

  const sparkline = (() => {
    if (!visual.categoryCol) {
      return rows.slice(0, 12).map((r) => Number(r[visual.valueCol ?? ""] ?? 0) || 0);
    }
    const groups = new Map<string, BiTable["rows"]>();
    for (const r of rows) {
      const key = String(r[visual.categoryCol] ?? "—");
      const arr = groups.get(key) ?? [];
      arr.push(r);
      groups.set(key, arr);
    }
    return Array.from(groups.values())
      .slice(0, 12)
      .map((grp) => evalMetric(grp, visual.valueCol));
  })();

  if (visual.kind === "scatter") {
    const xCol = visual.categoryCol ?? "";
    const yCol = visual.valueCol ?? "";
    const labelCol = visual.secondaryCol;
    const pts = rows.slice(0, 120).map((r, idx) => ({
      name: labelCol ? String(r[labelCol] ?? `#${idx + 1}`) : `#${idx + 1}`,
      x: asNum(r[xCol] ?? idx),
      y: asNum(r[yCol] ?? 0),
    }));
    return {
      categories: [],
      series: [],
      kpiValue,
      sparkline,
      scatterPoints: pts,
      tableColumns: [],
      tableRows: rows,
      rowCount: rows.length,
      selectedCategory: null,
    };
  }

  if (visual.kind === "table" || visual.kind === "slicer") {
    const table = project.tables.find((t) => t.id === visual.tableId);
    const cols = table ? table.columns.map((c) => c.name) : [];
    const distinctCats = visual.categoryCol
      ? Array.from(new Set((table?.rows ?? []).map((r) => String(r[visual.categoryCol!] ?? "Sin dato"))))
      : [];
    return {
      categories: distinctCats,
      series: [],
      kpiValue,
      sparkline,
      scatterPoints: [],
      tableColumns: cols,
      tableRows: rows,
      rowCount: rows.length,
      selectedCategory:
        crossFilter && crossFilter.visualId === visual.id ? crossFilter.value : null,
    };
  }

  const catCol = visual.categoryCol;
  if (!catCol) {
    return {
      categories: [measure?.name ?? visual.valueCol ?? "Total"],
      series: [{ name: measure?.name ?? visual.valueCol ?? "Valor", values: [kpiValue] }],
      kpiValue,
      sparkline,
      scatterPoints: [],
      tableColumns: [],
      tableRows: rows,
      rowCount: rows.length,
      selectedCategory: null,
    };
  }

  const groups = new Map<string, BiTable["rows"]>();
  for (const r of rows) {
    const key = String(r[catCol] ?? "Sin dato");
    const arr = groups.get(key) ?? [];
    arr.push(r);
    groups.set(key, arr);
  }

  const metricCols =
    visual.valueCols && visual.valueCols.length > 0 && !measure
      ? visual.valueCols
      : [visual.valueCol ?? ""];

  const entries = Array.from(groups.entries());
  // Preserve chronological order if category looks like month/date, otherwise sort descending
  const looksTemporal =
    entries.length > 0 && /^(\d{4}-\d{2}|20\d{2}|ene|feb|mar|abr|may|jun)/i.test(entries[0][0]);
  if (!looksTemporal && visual.kind !== "line" && visual.kind !== "area") {
    entries.sort((a, b) => evalMetric(b[1], metricCols[0]) - evalMetric(a[1], metricCols[0]));
  }

  const categories = entries.map(([k]) => k);
  const series: AggregatedSeries[] = metricCols.map((colName) => ({
    name: measure ? measure.name : colName || "Conteo",
    values: entries.map(([, grpRows]) => evalMetric(grpRows, colName)),
  }));

  const selectedCategory =
    crossFilter && crossFilter.visualId === visual.id && crossFilter.column === catCol
      ? crossFilter.value
      : null;

  return {
    categories,
    series,
    kpiValue,
    sparkline,
    scatterPoints: [],
    tableColumns: [],
    tableRows: rows,
    rowCount: rows.length,
    selectedCategory,
  };
}

// ---------------------------------------------------------------------------
// Deterministic Query Runner (EVALUATE / TOPN / FILTER / SUMMARIZE / ROW / MEASURES)
// ---------------------------------------------------------------------------

export interface QueryExecutionResult {
  columns: string[];
  rows: Array<Record<string, ExprVal>>;
  durationMs: number;
  summary: string;
}

function splitTopLevelArgs(inner: string): string[] {
  const args: string[] = [];
  let cur = "";
  let depth = 0;
  let inQuotes = false;
  let quoteCh = "";
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if ((ch === '"' || ch === "'") && (!inQuotes || ch === quoteCh)) {
      inQuotes = !inQuotes;
      quoteCh = inQuotes ? ch : "";
      cur += ch;
    } else if (!inQuotes && (ch === "(" || ch === "[")) {
      depth += 1;
      cur += ch;
    } else if (!inQuotes && (ch === ")" || ch === "]")) {
      depth = Math.max(0, depth - 1);
      cur += ch;
    } else if (!inQuotes && depth === 0 && ch === ",") {
      args.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) args.push(cur.trim());
  return args;
}

function extractColName(raw: string): string {
  const m = /\[([^\]]+)\]/.exec(raw);
  return m ? m[1].trim() : raw.replace(/^["']|["']$/g, "").trim();
}

export function runColibriQuery(project: ColibriProject, code: string): QueryExecutionResult {
  const start = performance.now();
  const cleanLines = code
    .split(/\r?\n/)
    .map((l) => l.replace(/\/\/.*$/, "").trim())
    .filter(Boolean);
  const fullText = cleanLines.join(" ").trim();
  const evalMatch = /^EVALUATE\s+([\s\S]+)$/i.exec(fullText);
  if (!evalMatch) {
    throw new Error("La consulta debe iniciar con EVALUATE (ej. EVALUATE Ventas o EVALUATE SUMMARIZE(...)).");
  }
  const expr = evalMatch[1].trim().replace(/;+$/, "");

  const rowsMap = new Map(project.tables.map((t) => [t.id, t.rows]));

  if (/^MEASURES$/i.test(expr)) {
    const rows = project.measures.map((m) => {
      const val = evaluateMeasureExpression(m.expression, project, rowsMap, m.tableId);
      const tbl = project.tables.find((t) => t.id === m.tableId);
      return {
        Medida: m.name,
        Tabla: tbl?.name ?? "Modelo",
        Expresion: m.expression,
        Valor: formatBiValue(val, m.format),
      };
    });
    return {
      columns: ["Medida", "Tabla", "Expresion", "Valor"],
      rows,
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      summary: `${rows.length} medidas evaluadas`,
    };
  }

  const fnCall = /^([A-Za-z_]+)\s*\(([\s\S]*)\)$/.exec(expr);
  if (!fnCall) {
    const table = project.tables.find((t) => t.name.toLowerCase() === expr.toLowerCase());
    if (!table) {
      throw new Error(`Tabla no encontrada en el modelo: '${expr}'.`);
    }
    return {
      columns: table.columns.map((c) => c.name),
      rows: table.rows.slice(0, 200),
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      summary: `${table.rows.length} filas en ${table.name}`,
    };
  }

  const fnName = fnCall[1].toUpperCase();
  const args = splitTopLevelArgs(fnCall[2]);

  if (fnName === "TOPN") {
    const n = Math.max(1, Math.min(500, Number(args[0] ?? 10)));
    const tblName = (args[1] ?? "").trim();
    const tbl = project.tables.find((t) => t.name.toLowerCase() === tblName.toLowerCase());
    if (!tbl) throw new Error(`Tabla '${tblName}' no encontrada en TOPN.`);
    const orderCol = extractColName(args[2] ?? tbl.columns[0]?.name ?? "");
    const dir = (args[3] ?? "DESC").toUpperCase();
    const sorted = [...tbl.rows].sort((a, b) => {
      const va = a[orderCol];
      const vb = b[orderCol];
      const na = typeof va === "number" ? va : Number(va);
      const nb = typeof vb === "number" ? vb : Number(vb);
      const cmp =
        Number.isFinite(na) && Number.isFinite(nb)
          ? na - nb
          : String(va ?? "").localeCompare(String(vb ?? ""));
      return dir === "ASC" ? cmp : -cmp;
    });
    const slice = sorted.slice(0, n);
    return {
      columns: tbl.columns.map((c) => c.name),
      rows: slice,
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      summary: `TOPN(${slice.length}) sobre ${tbl.name} ordenado por ${orderCol} (${dir})`,
    };
  }

  if (fnName === "FILTER") {
    const tblName = (args[0] ?? "").trim();
    const tbl = project.tables.find((t) => t.name.toLowerCase() === tblName.toLowerCase());
    if (!tbl) throw new Error(`Tabla '${tblName}' no encontrada en FILTER.`);
    const condExpr = args.slice(1).join(",");
    if (!condExpr) throw new Error("FILTER requiere una condición (ej. [Unidades] > 10).");
    const matched = tbl.rows.filter((r) => Boolean(evaluateRowExpression(condExpr, r)));
    return {
      columns: tbl.columns.map((c) => c.name),
      rows: matched.slice(0, 200),
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      summary: `${matched.length} filas cumplen la condición`,
    };
  }

  if (fnName === "SUMMARIZE") {
    const tblName = (args[0] ?? "").trim();
    const tbl = project.tables.find((t) => t.name.toLowerCase() === tblName.toLowerCase());
    if (!tbl) throw new Error(`Tabla '${tblName}' no encontrada en SUMMARIZE.`);
    const groupCol = extractColName(args[1] ?? "");
    if (!groupCol) throw new Error("SUMMARIZE requiere columna de agrupación.");

    const specs: Array<{ alias: string; agg: BiAggregation; col: string }> = [];
    for (let i = 2; i + 1 < args.length; i += 2) {
      const alias = args[i].replace(/^["']|["']$/g, "").trim();
      const aggCall = args[i + 1].trim();
      const m = /^(SUM|AVG|AVERAGE|COUNT|DISTINCTCOUNT|MIN|MAX)\(([^)]+)\)$/i.exec(aggCall);
      if (!m) {
        throw new Error(`Expresión no soportada en SUMMARIZE: ${aggCall}`);
      }
      const key = m[1].toUpperCase();
      const agg: BiAggregation =
        key === "AVERAGE" || key === "AVG"
          ? "avg"
          : key === "COUNT"
            ? "count"
            : key === "DISTINCTCOUNT"
              ? "distinct"
              : key === "MIN"
                ? "min"
                : key === "MAX"
                  ? "max"
                  : "sum";
      specs.push({ alias, agg, col: extractColName(m[2]) });
    }

    const groups = new Map<string, BiTable["rows"]>();
    for (const r of tbl.rows) {
      const k = String(r[groupCol] ?? "Sin dato");
      const arr = groups.get(k) ?? [];
      arr.push(r);
      groups.set(k, arr);
    }

    const outRows = Array.from(groups.entries()).map(([k, grp]) => {
      const row: Record<string, ExprVal> = { [groupCol]: k };
      for (const sp of specs) {
        row[sp.alias] = Math.round(aggregateNumericValues(grp.map((r) => r[sp.col]), sp.agg) * 100) / 100;
      }
      return row;
    });

    if (specs[0]) {
      const sortKey = specs[0].alias;
      outRows.sort((a, b) => asNum(b[sortKey]) - asNum(a[sortKey]));
    }

    return {
      columns: [groupCol, ...specs.map((s) => s.alias)],
      rows: outRows,
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      summary: `${outRows.length} grupos agregados desde ${tbl.name}`,
    };
  }

  if (fnName === "ROW") {
    const outRow: Record<string, ExprVal> = {};
    const cols: string[] = [];
    const defaultTableId = project.tables[0]?.id ?? "";
    for (let i = 0; i + 1 < args.length; i += 2) {
      const alias = args[i].replace(/^["']|["']$/g, "").trim();
      const rawExpr = args[i + 1].trim();
      cols.push(alias);
      outRow[alias] = evaluateMeasureExpression(rawExpr, project, rowsMap, defaultTableId);
    }
    return {
      columns: cols,
      rows: [outRow],
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      summary: "Fila calculada del modelo",
    };
  }

  throw new Error(`Función de consulta no reconocida: ${fnName}. Usa TOPN, FILTER, SUMMARIZE, ROW o MEASURES.`);
}

// ---------------------------------------------------------------------------
// Sample & Blank Projects (3 Connected Tables + Live Cross-Filter Ready)
// ---------------------------------------------------------------------------

export function createSampleColibriProject(title = "Informe Comercial TYHCO"): ColibriProject {
  const tblRegiones: BiTable = {
    id: "tbl-regiones",
    name: "Regiones",
    sourceLabel: "Catálogo TYHCO",
    columns: [
      { name: "IdRegion", type: "text" },
      { name: "Region", type: "text" },
      { name: "Zona", type: "text" },
      { name: "Coordinador", type: "text" },
    ],
    rows: [
      { IdRegion: "GAM", Region: "Gran Área Metropolitana", Zona: "Central", Coordinador: "M. Solís" },
      { IdRegion: "PAC", Region: "Pacífico Central", Zona: "Costa", Coordinador: "L. Méndez" },
      { IdRegion: "CAR", Region: "Caribe", Zona: "Atlántica", Coordinador: "A. Vargas" },
      { IdRegion: "NOR", Region: "Zona Norte", Zona: "Norte", Coordinador: "D. Rojas" },
      { IdRegion: "GUA", Region: "Guanacaste", Zona: "Pacífico Norte", Coordinador: "C. Mora" },
      { IdRegion: "SUR", Region: "Zona Sur", Zona: "Sur", Coordinador: "J. Araya" },
    ],
    modelPos: { x: 40, y: 46 },
  };

  const tblProductos: BiTable = {
    id: "tbl-productos",
    name: "Productos",
    sourceLabel: "Catálogo TYHCO",
    columns: [
      { name: "IdProducto", type: "text" },
      { name: "Producto", type: "text" },
      { name: "Categoria", type: "text" },
      { name: "Licencia", type: "text" },
      { name: "CostoUnitario", type: "number" },
    ],
    rows: [
      { IdProducto: "P-YIG", Producto: "Yigüirro Pro", Categoria: "Documentos", Licencia: "MIT/Apache-2.0", CostoUnitario: 12000 },
      { IdProducto: "P-HOR", Producto: "Hormiga Grid", Categoria: "Cálculo", Licencia: "MIT/Apache-2.0", CostoUnitario: 14500 },
      { IdProducto: "P-TUC", Producto: "Tucán Deck", Categoria: "Presentaciones", Licencia: "MIT/Apache-2.0", CostoUnitario: 11000 },
      { IdProducto: "P-COL", Producto: "Colibrí BI", Categoria: "Analítica", Licencia: "MIT/Apache-2.0", CostoUnitario: 18500 },
      { IdProducto: "P-MCP", Producto: "Estación MCP", Categoria: "Automatización", Licencia: "Local-First", CostoUnitario: 9500 },
    ],
    modelPos: { x: 40, y: 268 },
  };

  const tblVentas: BiTable = {
    id: "tbl-ventas",
    name: "Ventas",
    sourceLabel: "Muestra Local CR",
    columns: [
      { name: "IdVenta", type: "text" },
      { name: "Mes", type: "text" },
      { name: "IdRegion", type: "text" },
      { name: "IdProducto", type: "text" },
      { name: "Categoria", type: "text" },
      { name: "Canal", type: "text" },
      { name: "Unidades", type: "number" },
      { name: "IngresoCRC", type: "number" },
      { name: "MetaCRC", type: "number" },
      { name: "MargenPct", type: "number" },
    ],
    rows: [
      { IdVenta: "V-101", Mes: "2026-01", IdRegion: "GAM", IdProducto: "P-YIG", Categoria: "Documentos", Canal: "Pyme Directo", Unidades: 38, IngresoCRC: 912000, MetaCRC: 850000, MargenPct: 34 },
      { IdVenta: "V-102", Mes: "2026-01", IdRegion: "GAM", IdProducto: "P-HOR", Categoria: "Cálculo", Canal: "Institucional", Unidades: 44, IngresoCRC: 1188000, MetaCRC: 1100000, MargenPct: 38 },
      { IdVenta: "V-103", Mes: "2026-01", IdRegion: "GUA", IdProducto: "P-COL", Categoria: "Analítica", Canal: "Empresarial", Unidades: 22, IngresoCRC: 792000, MetaCRC: 750000, MargenPct: 42 },
      { IdVenta: "V-104", Mes: "2026-01", IdRegion: "CAR", IdProducto: "P-TUC", Categoria: "Presentaciones", Canal: "Educación", Unidades: 30, IngresoCRC: 600000, MetaCRC: 580000, MargenPct: 31 },
      { IdVenta: "V-105", Mes: "2026-02", IdRegion: "GAM", IdProducto: "P-COL", Categoria: "Analítica", Canal: "Empresarial", Unidades: 34, IngresoCRC: 1224000, MetaCRC: 1120000, MargenPct: 44 },
      { IdVenta: "V-106", Mes: "2026-02", IdRegion: "NOR", IdProducto: "P-HOR", Categoria: "Cálculo", Canal: "Cooperativa", Unidades: 29, IngresoCRC: 783000, MetaCRC: 760000, MargenPct: 36 },
      { IdVenta: "V-107", Mes: "2026-02", IdRegion: "PAC", IdProducto: "P-YIG", Categoria: "Documentos", Canal: "Pyme Directo", Unidades: 26, IngresoCRC: 624000, MetaCRC: 600000, MargenPct: 33 },
      { IdVenta: "V-108", Mes: "2026-02", IdRegion: "SUR", IdProducto: "P-MCP", Categoria: "Automatización", Canal: "Cooperativa", Unidades: 18, IngresoCRC: 378000, MetaCRC: 400000, MargenPct: 29 },
      { IdVenta: "V-109", Mes: "2026-03", IdRegion: "GAM", IdProducto: "P-HOR", Categoria: "Cálculo", Canal: "Empresarial", Unidades: 52, IngresoCRC: 1456000, MetaCRC: 1320000, MargenPct: 40 },
      { IdVenta: "V-110", Mes: "2026-03", IdRegion: "GUA", IdProducto: "P-YIG", Categoria: "Documentos", Canal: "Educación", Unidades: 35, IngresoCRC: 840000, MetaCRC: 810000, MargenPct: 35 },
      { IdVenta: "V-111", Mes: "2026-03", IdRegion: "CAR", IdProducto: "P-COL", Categoria: "Analítica", Canal: "Institucional", Unidades: 24, IngresoCRC: 888000, MetaCRC: 840000, MargenPct: 41 },
      { IdVenta: "V-112", Mes: "2026-03", IdRegion: "PAC", IdProducto: "P-TUC", Categoria: "Presentaciones", Canal: "Pyme Directo", Unidades: 27, IngresoCRC: 567000, MetaCRC: 550000, MargenPct: 32 },
      { IdVenta: "V-113", Mes: "2026-04", IdRegion: "GAM", IdProducto: "P-COL", Categoria: "Analítica", Canal: "Empresarial", Unidades: 46, IngresoCRC: 1702000, MetaCRC: 1550000, MargenPct: 46 },
      { IdVenta: "V-114", Mes: "2026-04", IdRegion: "NOR", IdProducto: "P-YIG", Categoria: "Documentos", Canal: "Cooperativa", Unidades: 32, IngresoCRC: 768000, MetaCRC: 740000, MargenPct: 34 },
      { IdVenta: "V-115", Mes: "2026-04", IdRegion: "GUA", IdProducto: "P-HOR", Categoria: "Cálculo", Canal: "Pyme Directo", Unidades: 31, IngresoCRC: 868000, MetaCRC: 820000, MargenPct: 37 },
      { IdVenta: "V-116", Mes: "2026-04", IdRegion: "SUR", IdProducto: "P-TUC", Categoria: "Presentaciones", Canal: "Educación", Unidades: 21, IngresoCRC: 441000, MetaCRC: 450000, MargenPct: 30 },
      { IdVenta: "V-117", Mes: "2026-05", IdRegion: "GAM", IdProducto: "P-YIG", Categoria: "Documentos", Canal: "Institucional", Unidades: 49, IngresoCRC: 1176000, MetaCRC: 1100000, MargenPct: 36 },
      { IdVenta: "V-118", Mes: "2026-05", IdRegion: "CAR", IdProducto: "P-HOR", Categoria: "Cálculo", Canal: "Empresarial", Unidades: 37, IngresoCRC: 1036000, MetaCRC: 980000, MargenPct: 39 },
      { IdVenta: "V-119", Mes: "2026-05", IdRegion: "NOR", IdProducto: "P-COL", Categoria: "Analítica", Canal: "Pyme Directo", Unidades: 28, IngresoCRC: 1036000, MetaCRC: 950000, MargenPct: 43 },
      { IdVenta: "V-120", Mes: "2026-05", IdRegion: "PAC", IdProducto: "P-MCP", Categoria: "Automatización", Canal: "Empresarial", Unidades: 25, IngresoCRC: 550000, MetaCRC: 520000, MargenPct: 35 },
      { IdVenta: "V-121", Mes: "2026-06", IdRegion: "GAM", IdProducto: "P-COL", Categoria: "Analítica", Canal: "Empresarial", Unidades: 58, IngresoCRC: 2146000, MetaCRC: 1900000, MargenPct: 48 },
      { IdVenta: "V-122", Mes: "2026-06", IdRegion: "GUA", IdProducto: "P-HOR", Categoria: "Cálculo", Canal: "Institucional", Unidades: 42, IngresoCRC: 1176000, MetaCRC: 1080000, MargenPct: 40 },
      { IdVenta: "V-123", Mes: "2026-06", IdRegion: "CAR", IdProducto: "P-YIG", Categoria: "Documentos", Canal: "Pyme Directo", Unidades: 33, IngresoCRC: 792000, MetaCRC: 760000, MargenPct: 35 },
      { IdVenta: "V-124", Mes: "2026-06", IdRegion: "SUR", IdProducto: "P-MCP", Categoria: "Automatización", Canal: "Cooperativa", Unidades: 23, IngresoCRC: 506000, MetaCRC: 490000, MargenPct: 34 },
    ],
    modelPos: { x: 380, y: 120 },
  };

  const measures: BiMeasure[] = [
    {
      id: "m-ingresos",
      name: "Ingresos Totales",
      tableId: tblVentas.id,
      expression: "SUM(Ventas[IngresoCRC])",
      format: "currency",
    },
    {
      id: "m-unidades",
      name: "Unidades Vendidas",
      tableId: tblVentas.id,
      expression: "SUM(Ventas[Unidades])",
      format: "number",
    },
    {
      id: "m-ticket",
      name: "Ticket Promedio",
      tableId: tblVentas.id,
      expression: "DIVIDE(SUM(Ventas[IngresoCRC]), SUM(Ventas[Unidades]))",
      format: "currency",
    },
    {
      id: "m-meta",
      name: "Cumplimiento Meta",
      tableId: tblVentas.id,
      expression: "DIVIDE(SUM(Ventas[IngresoCRC]), SUM(Ventas[MetaCRC]))",
      format: "percent",
    },
  ];

  const relationships: BiRelationship[] = [
    {
      id: "rel-ventas-region",
      fromTableId: tblVentas.id,
      fromColumn: "IdRegion",
      toTableId: tblRegiones.id,
      toColumn: "IdRegion",
      cardinality: "many-to-one",
      active: true,
    },
    {
      id: "rel-ventas-producto",
      fromTableId: tblVentas.id,
      fromColumn: "IdProducto",
      toTableId: tblProductos.id,
      toColumn: "IdProducto",
      cardinality: "many-to-one",
      active: true,
    },
  ];

  const page1: BiPage = {
    id: "page-resumen",
    name: "Resumen Ejecutivo",
    visuals: [
      {
        id: "vis-kpi-ingresos",
        kind: "kpi",
        title: "Ingresos Totales",
        subtitle: "Evolución mensual (CRC)",
        tableId: tblVentas.id,
        categoryCol: "Mes",
        valueCol: "IngresoCRC",
        measureId: "m-ingresos",
        aggregation: "sum",
        format: "currency",
        colSpan: 4,
        rowSpan: 1,
        showSparkline: true,
        accentColor: "#9D4EDD",
      },
      {
        id: "vis-kpi-unidades",
        kind: "kpi",
        title: "Unidades Colocadas",
        subtitle: "Licencias activas en CR",
        tableId: tblVentas.id,
        categoryCol: "Mes",
        valueCol: "Unidades",
        measureId: "m-unidades",
        aggregation: "sum",
        format: "number",
        colSpan: 4,
        rowSpan: 1,
        showSparkline: true,
        accentColor: "#00A8FF",
      },
      {
        id: "vis-kpi-meta",
        kind: "kpi",
        title: "Cumplimiento de Meta",
        subtitle: "Ingreso real / Meta mensual",
        tableId: tblVentas.id,
        categoryCol: "Mes",
        valueCol: "IngresoCRC",
        measureId: "m-meta",
        aggregation: "avg",
        format: "percent",
        colSpan: 4,
        rowSpan: 1,
        showSparkline: true,
        accentColor: "#00E599",
      },
      {
        id: "vis-slicer-region",
        kind: "slicer",
        title: "Segmentador por Región (Relacional)",
        subtitle: "Propaga hacia Ventas 1:*",
        tableId: tblRegiones.id,
        categoryCol: "Region",
        aggregation: "count",
        format: "number",
        colSpan: 12,
        rowSpan: 1,
      },
      {
        id: "vis-col-categoria",
        kind: "column",
        title: "Ingresos por Categoría (clic para filtrar)",
        tableId: tblVentas.id,
        categoryCol: "Categoria",
        valueCol: "IngresoCRC",
        aggregation: "sum",
        format: "currency",
        colSpan: 6,
        rowSpan: 2,
        showLabels: true,
      },
      {
        id: "vis-area-mes",
        kind: "area",
        title: "Tendencia Mensual · Ingreso vs Meta",
        tableId: tblVentas.id,
        categoryCol: "Mes",
        valueCol: "IngresoCRC",
        valueCols: ["IngresoCRC", "MetaCRC"],
        aggregation: "sum",
        format: "currency",
        colSpan: 6,
        rowSpan: 2,
        smooth: true,
      },
      {
        id: "vis-donut-canal",
        kind: "donut",
        title: "Participación por Canal",
        tableId: tblVentas.id,
        categoryCol: "Canal",
        valueCol: "IngresoCRC",
        aggregation: "sum",
        format: "currency",
        colSpan: 5,
        rowSpan: 2,
        showLabels: true,
      },
      {
        id: "vis-tabla-detalle",
        kind: "table",
        title: "Detalle Operativo de Ventas",
        tableId: tblVentas.id,
        categoryCol: "IdVenta",
        valueCol: "IngresoCRC",
        aggregation: "sum",
        format: "currency",
        colSpan: 7,
        rowSpan: 2,
      },
    ],
  };

  const page2: BiPage = {
    id: "page-regiones",
    name: "Regiones y Productos",
    visuals: [
      {
        id: "vis-slicer-cat",
        kind: "slicer",
        title: "Segmentador de Categoría",
        tableId: tblVentas.id,
        categoryCol: "Categoria",
        aggregation: "count",
        format: "number",
        colSpan: 12,
        rowSpan: 1,
      },
      {
        id: "vis-bar-region",
        kind: "bar",
        title: "Ingresos por Código de Región",
        tableId: tblVentas.id,
        categoryCol: "IdRegion",
        valueCol: "IngresoCRC",
        aggregation: "sum",
        format: "currency",
        colSpan: 6,
        rowSpan: 2,
        showLabels: true,
      },
      {
        id: "vis-funnel-canal",
        kind: "funnel",
        title: "Embudo Comercial por Canal",
        tableId: tblVentas.id,
        categoryCol: "Canal",
        valueCol: "IngresoCRC",
        aggregation: "sum",
        format: "currency",
        colSpan: 6,
        rowSpan: 2,
        showLabels: true,
      },
      {
        id: "vis-scatter-margen",
        kind: "scatter",
        title: "Dispersión: Unidades vs Ingreso (CRC)",
        tableId: tblVentas.id,
        categoryCol: "Unidades",
        valueCol: "IngresoCRC",
        secondaryCol: "IdVenta",
        aggregation: "sum",
        format: "currency",
        colSpan: 12,
        rowSpan: 2,
      },
    ],
  };

  return {
    schemaVersion: 1,
    title,
    updatedAt: new Date().toISOString(),
    themeId: "tyhco-colibri",
    showGridlines: true,
    snapToGrid: true,
    lockObjects: false,
    mobileLayout: false,
    tables: [tblRegiones, tblProductos, tblVentas],
    measures,
    relationships,
    filters: [],
    pages: [page1, page2],
    queries: [
      {
        id: "q-resumen-cat",
        name: "Consulta 1 · Categorías",
        code: `// Consulta determinista de modelo local (sin dependencias externas)\nEVALUATE SUMMARIZE(\n  Ventas,\n  [Categoria],\n  "Ingresos", SUM([IngresoCRC]),\n  "Unidades", SUM([Unidades]),\n  "MargenProm", AVG([MargenPct])\n)`,
      },
      {
        id: "q-top-ventas",
        name: "Consulta 2 · Top 8",
        code: `// Top 8 operaciones por ingreso\nEVALUATE TOPN(8, Ventas, [IngresoCRC], DESC)`,
      },
    ],
  };
}

export function createBlankColibriProject(title = "Informe Colibrí"): ColibriProject {
  return {
    schemaVersion: 1,
    title,
    updatedAt: new Date().toISOString(),
    themeId: "tyhco-colibri",
    showGridlines: true,
    snapToGrid: true,
    lockObjects: false,
    mobileLayout: false,
    tables: [],
    measures: [],
    relationships: [],
    filters: [],
    pages: [
      {
        id: uid("page"),
        name: "Página 1",
        visuals: [],
      },
    ],
    queries: [
      {
        id: uid("q"),
        name: "Consulta 1",
        code: `// Carga una tabla o datos de muestra y ejecuta una consulta determinista\nEVALUATE MEASURES`,
      },
    ],
  };
}

export function buildExecutiveMarkdown(
  project: ColibriProject,
  pageId: string,
  crossFilter: CrossFilterState | null,
): string {
  const page = project.pages.find((p) => p.id === pageId) ?? project.pages[0];
  const lines: string[] = [
    `# ${project.title} — Resumen Colibrí BI`,
    "",
    `- **Página:** ${page?.name ?? "Principal"}`,
    `- **Tablas en el modelo:** ${project.tables.map((t) => `${t.name} (${t.rows.length} filas)`).join(" · ") || "Sin tablas"}`,
    `- **Medidas:** ${project.measures.length}`,
    crossFilter ? `- **Filtro cruzado activo:** ${crossFilter.column} = ${crossFilter.value}` : "- **Filtro cruzado:** Ninguno (vista completa)",
    "",
  ];

  if (page) {
    lines.push("## Visuales e Indicadores", "");
    for (const v of page.visuals) {
      if (v.kind === "textbox" || v.kind === "shape") {
        if (v.textContent?.trim()) lines.push(`### ${v.title}`, "", v.textContent.trim(), "");
        continue;
      }
      const agg = aggregateVisualData(project, page.id, v, crossFilter);
      if (v.kind === "kpi") {
        lines.push(`- **${v.title}:** ${formatBiValue(agg.kpiValue, v.format)}`);
      } else if (agg.series[0]) {
        lines.push("", `### ${v.title}`, "");
        lines.push("| Categoría | Valor |", "| --- | ---: |");
        agg.categories.slice(0, 12).forEach((cat, idx) => {
          lines.push(`| ${cat} | ${formatBiValue(agg.series[0].values[idx] ?? 0, v.format)} |`);
        });
        lines.push("");
      }
    }
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Local Recent Projects Storage (Browser & Desktop UI)
// ---------------------------------------------------------------------------

const COLIBRI_RECENTS_KEY = "tyhco.colibri.recents.v1";
const COLIBRI_PROJECT_PREFIX = "tyhco.colibri.project.";

export function loadColibriRecents(): ColibriRecentMeta[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(COLIBRI_RECENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ColibriRecentMeta[]) : [];
  } catch {
    return [];
  }
}

export function saveColibriRecent(project: ColibriProject, recentId?: string): string {
  const id = recentId || project.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "proyecto";
  if (typeof window === "undefined") return id;
  try {
    const snapshot: ColibriProject = { ...project, updatedAt: new Date().toISOString() };
    window.localStorage.setItem(`${COLIBRI_PROJECT_PREFIX}${id}`, JSON.stringify(snapshot));
    const current = loadColibriRecents().filter((item) => item.id !== id);
    const meta: ColibriRecentMeta = {
      id,
      title: project.title,
      updatedAt: snapshot.updatedAt,
      tableCount: project.tables.length,
      pageCount: project.pages.length,
      visualCount: project.pages.reduce((sum, p) => sum + p.visuals.length, 0),
    };
    window.localStorage.setItem(COLIBRI_RECENTS_KEY, JSON.stringify([meta, ...current].slice(0, 12)));
  } catch {
    // Ignore storage quota errors silently
  }
  return id;
}

export function loadColibriRecentProject(id: string): ColibriProject | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${COLIBRI_PROJECT_PREFIX}${id}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ColibriProject;
    if (parsed && Array.isArray(parsed.tables) && Array.isArray(parsed.pages)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}
