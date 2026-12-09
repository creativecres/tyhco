export type ModuleKind = "yiguirro" | "hormiga" | "tucan" | "board" | "colibri";
export type ThemeMode = "ivory" | "nocturne";
export type RuntimeMode = "tauri" | "browser-preview";

export interface SessionSummary {
  id: string;
  module: ModuleKind;
  title: string;
  path: string | null;
  dirty: boolean;
  revision: number;
  accent: string;
  canUndo: boolean;
  canRedo: boolean;
}

export interface CommandDescriptor {
  id: string;
  label: string;
  category: string;
  shortcut: string | null;
  mutates: boolean;
}

export interface RecentEntry {
  path: string;
  title: string;
  module: ModuleKind;
  openedAt: string;
}

export interface DocBlockDto {
  index: number;
  kind: "paragraph" | "table";
  text: string;
  style: string | null;
  rows: number | null;
  cols: number | null;
}

export interface DocsInspectDto {
  title: string;
  pageCount: number;
  wordCount: number;
  revision: number;
  dirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  zoom: number;
  darkMode: boolean;
  blocks: DocBlockDto[];
}

export interface SheetMetaDto {
  index: number;
  name: string;
  active: boolean;
  usedRows: number;
  usedCols: number;
  chartCount: number;
}

export interface CellDto {
  row: number;
  col: number;
  display: string;
  edit: string;
  formula: string | null;
  numFmt: string;
  valueKind: "empty" | "number" | "text" | "bool" | "error" | "array";
  numericValue: number | null;
  bold: boolean;
  italic: boolean;
  fgHex: string | null;
  bgHex: string | null;
  hAlign: "general" | "left" | "center" | "right";
}

export interface MergeDto {
  r0: number;
  c0: number;
  r1: number;
  c1: number;
}

export interface ViewportSliceDto {
  sheetIndex: number;
  sheetName: string;
  r0: number;
  c0: number;
  rows: number;
  cols: number;
  defaultColWidth: number;
  defaultRowHeight: number;
  colWidths: Array<[number, number]>;
  rowHeights: Array<[number, number]>;
  cells: CellDto[];
  merges: MergeDto[];
}

export interface EChartsSeriesDto {
  name: string;
  values: Array<number | null>;
  x: Array<number | null> | null;
  sizes: Array<number | null> | null;
  colorHex: string;
  kind: string;
  smooth: boolean;
  secondary: boolean;
}

export interface EChartsChartDto {
  id: number;
  title: string;
  kind: string;
  xTitle: string | null;
  yTitle: string | null;
  categories: string[];
  series: EChartsSeriesDto[];
}

export interface SlideSummaryDto {
  index: number;
  id: number;
  title: string;
  notes: string;
  hidden: boolean;
  shapeCount: number;
}

export interface DeckMetaDto {
  title: string;
  widthPt: number;
  heightPt: number;
  activeSlide: number;
  slides: SlideSummaryDto[];
}

export interface PlacedShapeDto {
  id: number;
  parent: number | null;
  isGroup: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
}

export type BoardNodeKind =
  | "note"
  | "task"
  | "fileLink"
  | "metric"
  | "group"
  | "shape"
  | "text"
  | "image"
  | "checklist";

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface BoardNode {
  id: string;
  kind: BoardNodeKind;
  title: string;
  body: string;
  x: number;
  y: number;
  w: number;
  h: number;
  accent: string;
  linkedPath?: string | null;
  linkedModule?: ModuleKind | null;
  tags: string[];
  checked?: boolean | null;
  shapeKind?: string | null;
  bgColor?: string | null;
  zIndex?: number;
  locked?: boolean;
  checklist?: ChecklistItem[];
  imageDataUrl?: string | null;
}

export interface BoardEdge {
  id: string;
  from: string;
  to: string;
  label?: string | null;
  dashed: boolean;
  style?: "curve" | "straight" | "ortho" | string;
  color?: string | null;
  arrow?: boolean;
}

export interface BoardStroke {
  id: string;
  color: string;
  width: number;
  opacity?: number;
  points: Array<[number, number]>;
}

export interface BoardViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface BoardDocument {
  schemaVersion: number;
  title: string;
  viewport: BoardViewport;
  nodes: BoardNode[];
  edges: BoardEdge[];
  strokes?: BoardStroke[];
}

export interface McpToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface McpTelemetryEvent {
  id: string;
  timestamp: string;
  method: string;
  tool: string | null;
  ok: boolean;
  durationMs: number;
  summary: string;
}

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: unknown;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}
