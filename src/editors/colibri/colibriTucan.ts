import * as echarts from "echarts";
import type { EmbeddedBridgeEntry } from "../../lib/embeddedRegistry";
import type { ThemeMode } from "../../lib/types";
import { buildColibriEChartOption } from "./colibriCharts";
import { aggregateVisualData, formatBiValue, getBiTheme } from "./colibriEngine";
import type { BiPage, ColibriProject, CrossFilterState } from "./colibriTypes";

export interface ColibriSlide {
  title: string;
  body?: string;
  png?: string;
  table?: string[][];
  notes: string;
}

/**
 * Render from the source report, not document.querySelector: another channel may
 * be mounted, hidden, zoomed or still animating. Each visual becomes one slide.
 * Charts are snapshots; titles, KPI values and table summaries remain editable.
 */
export async function prepareColibriSlides(
  project: ColibriProject,
  page: BiPage,
  crossFilter: CrossFilterState | null,
  theme: ThemeMode,
): Promise<ColibriSlide[]> {
  await document.fonts.ready;
  const slides: ColibriSlide[] = [];
  const palette = getBiTheme(project.themeId).colors;
  const context = `${project.title} · ${page.name}\nInstantánea de Colibrí; no está vinculada en vivo.\n${
    crossFilter ? `Filtro cruzado: ${crossFilter.column} = ${crossFilter.value}` : "Sin filtro cruzado."
  }\nFiltros del proyecto: ${JSON.stringify(project.filters.filter((filter) => filter.enabled))}`;

  for (const visual of page.visuals) {
    const notes = `${context}\nVisual: ${visual.title}`;
    if (visual.kind === "textbox" || visual.kind === "shape") {
      slides.push({ title: visual.title, body: visual.textContent ?? "", notes });
      continue;
    }
    const data = aggregateVisualData(project, page.id, visual, crossFilter);
    if (visual.kind === "kpi") {
      slides.push({
        title: visual.title,
        body: `${formatBiValue(data.kpiValue, visual.format)}\n${data.rowCount} registros`,
        notes,
      });
    } else if (visual.kind === "table" && data.tableColumns.length) {
      // Paginate rows AND columns; a native table stays editable and doesn't
      // turn a wide dataset into an overflowing paragraph or omit its tail.
      const rowPages = Math.max(1, Math.ceil(data.tableRows.length / 8));
      const colPages = Math.ceil(data.tableColumns.length / 6);
      for (let rowPage = 0; rowPage < rowPages; rowPage++) {
        for (let colPage = 0; colPage < colPages; colPage++) {
          const columns = data.tableColumns.slice(colPage * 6, (colPage + 1) * 6);
          slides.push({
            title: `${visual.title} (${rowPage * colPages + colPage + 1}/${rowPages * colPages})`,
            table: [
              columns,
              ...data.tableRows.slice(rowPage * 8, (rowPage + 1) * 8)
                .map((row) => columns.map((col) => String(row[col] ?? "—"))),
            ],
            notes,
          });
        }
      }
    } else if (visual.kind === "slicer" || visual.kind === "table") {
      const rows = Array.from(new Set(data.tableRows.map(
        (row) => String(row[visual.categoryCol ?? ""] ?? "Sin dato"),
      )));
      const chunks = Math.max(1, Math.ceil(rows.length / 8));
      for (let i = 0; i < chunks; i++) {
        slides.push({
          title: `${visual.title}${chunks > 1 ? ` (${i + 1}/${chunks})` : ""}`,
          body: rows.slice(i * 8, (i + 1) * 8).join("\n") || "Sin datos con los filtros actuales.",
          notes,
        });
      }
    } else {
      const canvas = document.createElement("canvas");
      const chart = echarts.init(canvas, undefined, {
        renderer: "canvas", width: 1600, height: 760, devicePixelRatio: 1,
      });
      try {
        chart.setOption({
          ...buildColibriEChartOption(visual, data, palette, theme),
          animation: false,
          backgroundColor: theme === "nocturne" ? "#1C222F" : "#FDFCFA",
        });
        slides.push({
          title: visual.title,
          png: chart.getDataURL({ type: "png", pixelRatio: 1 }).split(",")[1],
          notes,
        });
      } finally {
        chart.dispose();
      }
    }
  }
  return slides;
}

export async function insertColibriSlides(
  bridge: EmbeddedBridgeEntry,
  slides: ColibriSlide[],
  onProgress: (completed: number, total: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  if (!slides.length) throw new Error("La página activa no tiene visuales para enviar.");
  const run = async (command: string, params: Record<string, unknown>) => {
    if (signal?.aborted) throw new Error("Envío cancelado.");
    const reply = await bridge.runPageCommand(command, params);
    // Some page API versions unwrap errors, others return the control envelope.
    if (reply && typeof reply === "object" && "ok" in reply && reply.ok === false) {
      throw new Error("error" in reply ? String(reply.error) : `Tucán rechazó ${command}.`);
    }
  };
  // The caller creates a dedicated channel. Replace its empty starter document
  // so Tucán doesn't retain an extra blank internal presentation.
  await run("file.close", {});
  await run("file.new", { blank: true, size: [960, 540] });
  await run("file.properties", {
    title: slides[0].notes.split("\n")[0],
    subject: "Informe de Colibrí · TYHCO",
  });
  for (const [index, slide] of slides.entries()) {
    await run("slide.new", {
      layout: slide.png || slide.table ? "titleOnly" : "titleAndContent",
      title: slide.title,
      ...(slide.body !== undefined ? { body: slide.body } : {}),
    });
    if (slide.png) {
      await run("insert.picture", {
        name: `colibri-${index + 1}.png`, data: slide.png, rect: [40, 110, 880, 418],
      });
    }
    if (slide.table) {
      await run("insert.table", {
        rows: slide.table.length, cols: slide.table[0].length,
        data: slide.table, rect: [40, 110, 880, 390],
      });
      await run("format.size", { size: 12 });
    }
    await run("slide.notes", { text: slide.notes });
    onProgress(index + 1, slides.length);
  }
  await run("slide.go", { index: 0 });
}
