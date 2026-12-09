import type { WorkspaceFileExtract } from "../../lib/fileImport";
import { fileNameStem } from "../../lib/fileImport";
import {
  parseCsvToTable,
  parseJsonToTable,
  parseMatrixToTable,
} from "./colibriEngine";
import type { BiTable } from "./colibriTypes";

function tableFromMatrix(
  name: string,
  values: unknown[][],
  sourceLabel: string,
  indexHint: number,
): BiTable {
  return parseMatrixToTable(name.replace(/\s+/g, "_"), values, sourceLabel, indexHint);
}

function biTableFromExtractedTable(
  extract: WorkspaceFileExtract,
  table: NonNullable<WorkspaceFileExtract["tables"]>[number],
  indexHint: number,
): BiTable {
  const headers = table.columns.map((column) => column.name);
  return parseMatrixToTable(
    table.name.replace(/\s+/g, "_"),
    [headers, ...table.rows],
    `${extract.fileName} · ${table.name}`,
    indexHint,
  );
}

function projectTablesFromExtract(
  extract: WorkspaceFileExtract,
  indexHint: number,
): BiTable[] {
  const project = (extract.json ?? {}) as Record<string, unknown>;
  if (!Array.isArray(project.tables) || !Array.isArray(project.pages)) return [];

  return project.tables.flatMap((item, offset) => {
    const rawTable = (item ?? {}) as Record<string, unknown>;
    const rawColumns = Array.isArray(rawTable.columns) ? rawTable.columns : [];
    const rawRows = Array.isArray(rawTable.rows) ? rawTable.rows : [];
    const headers: string[] = rawColumns.length
      ? rawColumns.map((col, index) => {
          const name = (col as Record<string, unknown>).name;
          return typeof name === "string" && name.trim() ? name.trim() : `Col_${index + 1}`;
        })
      : Array.from(
          rawRows.reduce((keys, row) => {
            if (row && typeof row === "object" && !Array.isArray(row)) {
              Object.keys(row as Record<string, unknown>).forEach((key) => keys.add(key));
            }
            return keys;
          }, new Set<string>()),
        );
    if (!headers.length) return [];
    const matrixRows = rawRows.map((row) => {
      if (Array.isArray(row)) return headers.map((_, index) => row[index]);
      const record = (row ?? {}) as Record<string, unknown>;
      return headers.map((header) => record[header]);
    });
    const name =
      typeof rawTable.name === "string" && rawTable.name.trim()
        ? rawTable.name.trim()
        : `${fileNameStem(extract.fileName)}_${offset + 1}`;
    try {
      return [
        parseMatrixToTable(
          name,
          [headers, ...matrixRows],
          `${extract.fileName} · proyecto Colibrí`,
          indexHint + offset,
        ),
      ];
    } catch {
      return [];
    }
  });
}

function extractToMatrix(extract: WorkspaceFileExtract): { name: string; values: unknown[][] } {
  if (extract.blocks?.length) {
    return {
      name: `${fileNameStem(extract.fileName)}_Contenido`,
      values: [
        ["Bloque", "Tipo", "Estilo", "Texto", "Caracteres"],
        ...extract.blocks.map((block, index) => [
          index + 1,
          block.kind,
          block.style ?? "",
          block.text,
          block.text.length,
        ]),
      ],
    };
  }

  if (extract.slides?.length) {
    return {
      name: `${fileNameStem(extract.fileName)}_Diapositivas`,
      values: [
        ["Diapositiva", "Título", "Notas", "Formas", "Oculta"],
        ...extract.slides.map((slide) => [
          slide.index + 1,
          slide.title,
          slide.notes,
          slide.shapeCount,
          slide.hidden,
        ]),
      ],
    };
  }

  if (extract.board?.nodes?.length) {
    return {
      name: `${fileNameStem(extract.fileName)}_Tarjetas`,
      values: [
        ["Tipo", "Título", "Contenido", "X", "Y", "Etiquetas"],
        ...extract.board.nodes.map((node) => [
          node.kind,
          node.title,
          node.body,
          node.x,
          node.y,
          node.tags.join(", "),
        ]),
      ],
    };
  }

  if (extract.text?.trim()) {
    const rows = extract.text
      .split(/\r?\n/)
      .map((line, index) => [index + 1, line])
      .filter(([, line]) => String(line).trim());
    return {
      name: `${fileNameStem(extract.fileName)}_Lineas`,
      values: [["Línea", "Texto"], ...rows],
    };
  }

  return {
    name: `${fileNameStem(extract.fileName)}_Archivo`,
    values: [
      ["Campo", "Valor"],
      ["Archivo", extract.fileName],
      ["Módulo origen", extract.module],
    ],
  };
}

export function biTablesFromExtract(extract: WorkspaceFileExtract, indexHint = 0): BiTable[] {
  const projectTables = projectTablesFromExtract(extract, indexHint);
  if (projectTables.length) return projectTables;

  if (extract.sheets?.length) {
    return extract.sheets
      .map((sheet, offset) => {
        const name = sheet.name || `${fileNameStem(extract.fileName)}_Hoja_${offset + 1}`;
        const label = `${extract.fileName} · ${sheet.name}${sheet.truncated ? " · muestra" : ""}`;
        return tableFromMatrix(name, sheet.values, label, indexHint + offset);
      })
      .filter((table) => table.rows.length > 0);
  }

  if (extract.sourceFormat === "csv" && extract.text) {
    return [parseCsvToTable(fileNameStem(extract.fileName), extract.text, indexHint)];
  }

  if (extract.sourceFormat === "json" && extract.text) {
    return [parseJsonToTable(fileNameStem(extract.fileName), extract.text, indexHint)];
  }

  if (extract.tables?.length) {
    return extract.tables
      .map((table, offset) => biTableFromExtractedTable(extract, table, indexHint + offset))
      .filter((table) => table.rows.length > 0);
  }

  const matrix = extractToMatrix(extract);
  return [tableFromMatrix(matrix.name, matrix.values, extract.fileName, indexHint)].filter(
    (table) => table.rows.length > 0,
  );
}
