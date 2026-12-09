export type BiFieldType = "text" | "number" | "date" | "boolean";

export type ColibriViewMode = "report" | "data" | "model" | "query";

export type ColibriRibbonTab = "inicio" | "insertar" | "modelado" | "ver";

export type BiVisualKind =
  | "kpi"
  | "column"
  | "bar"
  | "line"
  | "area"
  | "pie"
  | "donut"
  | "funnel"
  | "scatter"
  | "table"
  | "slicer"
  | "textbox"
  | "shape";

export type BiAggregation = "sum" | "avg" | "count" | "distinct" | "min" | "max";

export type BiValueFormat = "number" | "currency" | "percent" | "compact";

export type BiThemeId =
  | "tyhco-colibri"
  | "tyhco-spectral"
  | "studio-mono"
  | "emerald-pulse"
  | "amber-grid"
  | "nocturne-violet";

export interface BiColumn {
  name: string;
  type: BiFieldType;
  calculatedExpr?: string;
}

export interface BiMeasure {
  id: string;
  name: string;
  tableId: string;
  expression: string;
  format: BiValueFormat;
}

export interface BiTable {
  id: string;
  name: string;
  sourceLabel: string;
  columns: BiColumn[];
  rows: Array<Record<string, string | number | boolean | null>>;
  modelPos: { x: number; y: number };
}

export interface BiRelationship {
  id: string;
  fromTableId: string;
  fromColumn: string;
  toTableId: string;
  toColumn: string;
  cardinality: "many-to-one" | "one-to-many" | "one-to-one";
  active: boolean;
}

export interface BiFilterRule {
  id: string;
  scope: "report" | "page" | "visual";
  pageId?: string;
  visualId?: string;
  tableId: string;
  column: string;
  operator: "in" | "contains" | "gt" | "lt" | "eq";
  values: string[];
  numValue?: number;
  enabled: boolean;
}

export interface BiVisual {
  id: string;
  kind: BiVisualKind;
  title: string;
  subtitle?: string;
  tableId: string;
  categoryCol?: string;
  valueCol?: string;
  valueCols?: string[];
  measureId?: string;
  secondaryCol?: string;
  aggregation: BiAggregation;
  format: BiValueFormat;
  colSpan: number;
  rowSpan: number;
  smooth?: boolean;
  stacked?: boolean;
  showLabels?: boolean;
  showSparkline?: boolean;
  accentColor?: string;
  textContent?: string;
  shapeVariant?: "pill" | "rect" | "badge";
}

export interface BiPage {
  id: string;
  name: string;
  visuals: BiVisual[];
}

export interface BiQueryTab {
  id: string;
  name: string;
  code: string;
}

export interface ColibriProject {
  schemaVersion: number;
  title: string;
  updatedAt: string;
  themeId: BiThemeId;
  showGridlines: boolean;
  snapToGrid: boolean;
  lockObjects: boolean;
  mobileLayout: boolean;
  tables: BiTable[];
  measures: BiMeasure[];
  relationships: BiRelationship[];
  filters: BiFilterRule[];
  pages: BiPage[];
  queries: BiQueryTab[];
}

export interface CrossFilterState {
  visualId: string;
  tableId: string;
  column: string;
  value: string;
}

export interface ColibriRecentMeta {
  id: string;
  title: string;
  updatedAt: string;
  tableCount: number;
  pageCount: number;
  visualCount: number;
}
