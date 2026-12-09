import type { WorkspaceFileExtract } from "../../lib/fileImport";
import { MODULES_META } from "../../lib/icons";
import type { BoardDocument, BoardEdge, BoardNode, ModuleKind } from "../../lib/types";

const MAX_IMPORT_CARDS = 24;

function id(prefix: string): string {
  const cryptoObj = globalThis.crypto;
  return `${prefix}-${cryptoObj?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;
}

function truncate(text: string, max = 360): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function tablePreview(values: unknown[][], maxRows = 9, maxCols = 7): string {
  return values
    .slice(0, maxRows)
    .map((row) => row.slice(0, maxCols).map((cell) => String(cell ?? "")).join("  |  "))
    .join("\n");
}

function makeNode(partial: Omit<BoardNode, "id" | "tags"> & Partial<Pick<BoardNode, "tags">>): BoardNode {
  return { ...partial, id: id("node"), tags: partial.tags ?? ["importado"] };
}

function linkedModuleFor(module: ModuleKind): ModuleKind | null {
  return module === "board" ? null : module;
}

function rootNode(extract: WorkspaceFileExtract): BoardNode {
  const moduleMeta = MODULES_META[extract.module];
  return makeNode({
    kind: "fileLink",
    title: extract.fileName,
    body: `Fuente importada · ${moduleMeta.name}`,
    x: 80,
    y: 80,
    w: 290,
    h: 150,
    accent: moduleMeta.accent,
    linkedPath: extract.path,
    linkedModule: linkedModuleFor(extract.module),
    tags: ["fuente", extract.module],
  });
}

function connect(source: string, target: string, label = ""): BoardEdge {
  return { id: id("edge"), from: source, to: target, label, dashed: false, style: "curve" };
}

export interface BoardImportResult {
  nodes: BoardNode[];
  edges: BoardEdge[];
  summary: string;
}

export function buildBoardImport(extract: WorkspaceFileExtract): BoardImportResult {
  const root = rootNode(extract);
  const nodes: BoardNode[] = [root];
  const edges: BoardEdge[] = [];
  const gridX = (i: number) => 80 + (i % 4) * 300;
  const gridY = (i: number) => 280 + Math.floor(i / 4) * 220;
  const pushCard = (node: BoardNode, label = "") => {
    const index = nodes.length - 1;
    node.x = gridX(index);
    node.y = gridY(index);
    nodes.push(node);
    edges.push(connect(root.id, node.id, label));
  };

  if (extract.board && Array.isArray(extract.board.nodes)) {
    const offsetX = 430;
    const offsetY = 80;
    const idMap = new Map<string, string>();
    const imported = extract.board.nodes.slice(0, MAX_IMPORT_CARDS).map((node, idx) => {
      const next = {
        ...node,
        id: id("node"),
        x: node.x + offsetX,
        y: node.y + offsetY + idx * 2,
        tags: Array.from(new Set([...(node.tags ?? []), "importado"])),
      };
      idMap.set(node.id, next.id);
      return next;
    });
    nodes.push(...imported);
    for (const edge of extract.board.edges ?? []) {
      const from = idMap.get(edge.from);
      const to = idMap.get(edge.to);
      if (from && to) edges.push({ ...edge, id: id("edge"), from, to });
    }
    if (imported[0]) edges.push(connect(root.id, imported[0].id, "tablero"));
    return {
      nodes,
      edges,
      summary: `${imported.length} tarjetas traídas desde ${extract.fileName}`,
    };
  }

  if (extract.sheets?.length) {
    for (const [sheetIndex, sheet] of extract.sheets.entries()) {
      if (nodes.length >= MAX_IMPORT_CARDS + 1) break;
      const rows = sheet.values.filter((r) => r.some((v) => String(v ?? "").trim() !== "")).length;
      pushCard(
        makeNode({
          kind: "metric",
          title: sheet.name || `Hoja ${sheetIndex + 1}`,
          body: `${rows} filas con datos${sheet.truncated ? " · muestra recortada" : ""}`,
          x: 0,
          y: 0,
          w: 240,
          h: 120,
          accent: "#00E599",
          tags: ["hoja", "datos"],
        }),
        "hoja",
      );
      if (nodes.length < MAX_IMPORT_CARDS + 1) {
        pushCard(
          makeNode({
            kind: "note",
            title: `Muestra · ${sheet.name}`,
            body: tablePreview(sheet.values) || "Hoja sin valores visibles",
            x: 0,
            y: 0,
            w: 330,
            h: 210,
            accent: "#00E599",
            bgColor: "#F3EFE6",
            tags: ["muestra", "datos"],
          }),
          "preview",
        );
      }
    }
    return { nodes, edges, summary: `${extract.sheets.length} hoja(s) importadas` };
  }

  if (extract.blocks?.length) {
    const cards = extract.blocks
      .filter((b) => b.text.trim())
      .slice(0, MAX_IMPORT_CARDS);
    for (const block of cards) {
      pushCard(
        makeNode({
          kind: block.style?.toLowerCase().includes("head") ? "text" : "note",
          title: block.style || `Bloque ${block.index + 1}`,
          body: truncate(block.text),
          x: 0,
          y: 0,
          w: block.kind === "table" ? 360 : 280,
          h: block.kind === "table" ? 220 : 170,
          accent: "#00A8FF",
          bgColor: block.kind === "table" ? "#F3EFE6" : "#FEF08A",
          tags: ["documento", block.kind],
        }),
        block.kind,
      );
    }
    const docTables = extract.tables ?? [];
    for (const table of docTables) {
      if (nodes.length >= MAX_IMPORT_CARDS + 1) break;
      pushCard(
        makeNode({
          kind: "note",
          title: table.name,
          body: [
            table.columns.map((column) => column.name).join("  |  "),
            tablePreview(table.rows),
          ]
            .filter(Boolean)
            .join("\n"),
          x: 0,
          y: 0,
          w: 340,
          h: 210,
          accent: "#00A8FF",
          bgColor: "#F3EFE6",
          tags: ["tabla", "documento"],
        }),
        "tabla",
      );
    }
    return {
      nodes,
      edges,
      summary: `${cards.length} bloque(s) de documento importados${docTables.length ? ` · ${docTables.length} tabla(s)` : ""}`,
    };
  }

  if (extract.slides?.length) {
    for (const slide of extract.slides.slice(0, MAX_IMPORT_CARDS)) {
      const content = [
        ...(slide.texts ?? []).filter((text) => text !== slide.title),
        slide.notes,
      ]
        .filter(Boolean)
        .join("\n");
      pushCard(
        makeNode({
          kind: "task",
          title: `${slide.index + 1}. ${slide.title}`,
          body: truncate(content || `${slide.shapeCount} elementos visuales`, 620),
          x: 0,
          y: 0,
          w: 300,
          h: 190,
          accent: "#FFB000",
          tags: ["presentación", slide.hidden ? "oculta" : "visible"],
        }),
        "diapositiva",
      );
    }
    const slideTables = extract.tables ?? [];
    for (const table of slideTables) {
      if (nodes.length >= MAX_IMPORT_CARDS + 1) break;
      pushCard(
        makeNode({
          kind: "note",
          title: table.name,
          body: [
            table.columns.map((column) => column.name).join("  |  "),
            tablePreview(table.rows),
          ]
            .filter(Boolean)
            .join("\n"),
          x: 0,
          y: 0,
          w: 340,
          h: 210,
          accent: "#FFB000",
          bgColor: "#F3EFE6",
          tags: ["tabla", "presentación"],
        }),
        "tabla",
      );
    }
    return {
      nodes,
      edges,
      summary: `${extract.slides.length} diapositiva(s) importadas${slideTables.length ? ` · ${slideTables.length} tabla(s)` : ""}`,
    };
  }

  if (extract.tables?.length) {
    const imported = extract.tables.slice(0, MAX_IMPORT_CARDS);
    for (const table of imported) {
      pushCard(
        makeNode({
          kind: "note",
          title: table.name,
          body: [
            table.columns.map((column) => column.name).join("  |  "),
            tablePreview(table.rows),
          ]
            .filter(Boolean)
            .join("\n"),
          x: 0,
          y: 0,
          w: 340,
          h: 210,
          accent: MODULES_META[extract.module]?.accent ?? "#00E599",
          bgColor: "#F3EFE6",
          tags: ["tabla", "datos"],
        }),
        "tabla",
      );
    }
    return { nodes, edges, summary: `${imported.length} tabla(s) importadas` };
  }

  if (extract.text?.trim()) {
    const lines = extract.text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const chunks: string[] = [];
    let current = "";
    for (const line of lines) {
      if ((current + "\n" + line).length > 500 && current) {
        chunks.push(current);
        current = line;
      } else {
        current = current ? `${current}\n${line}` : line;
      }
      if (chunks.length >= MAX_IMPORT_CARDS) break;
    }
    if (current && chunks.length < MAX_IMPORT_CARDS) chunks.push(current);
    for (const [index, chunk] of chunks.entries()) {
      pushCard(
        makeNode({
          kind: extract.sourceFormat === "csv" ? "note" : "text",
          title: chunks.length > 1 ? `${extract.title} · ${index + 1}` : extract.title,
          body: truncate(chunk, 900),
          x: 0,
          y: 0,
          w: 310,
          h: 190,
          accent: extract.sourceFormat === "csv" ? "#00E599" : "#00A8FF",
          bgColor: extract.sourceFormat === "csv" ? "#F3EFE6" : undefined,
          tags: ["contenido"],
        }),
        "contenido",
      );
    }
    return { nodes, edges, summary: `${chunks.length} tarjeta(s) de contenido importadas` };
  }

  pushCard(
    makeNode({
      kind: "note",
      title: extract.title,
      body: "Archivo reconocido. Su contenido detallado no produjo tarjetas automáticas.",
      x: 0,
      y: 0,
      w: 300,
      h: 160,
      accent: "#FF5A36",
      bgColor: "#FEF08A",
    }),
    "archivo",
  );
  return { nodes, edges, summary: `Archivo vinculado: ${extract.fileName}` };
}

export function mergeBoardImport(
  board: BoardDocument,
  imported: BoardImportResult,
): BoardDocument {
  const maxZ = Math.max(0, ...board.nodes.map((n) => n.zIndex ?? 0));
  const nodes = imported.nodes.map((node, index) => ({ ...node, zIndex: maxZ + index + 1 }));
  return {
    ...board,
    nodes: [...board.nodes, ...nodes],
    edges: [...board.edges, ...imported.edges],
  };
}
