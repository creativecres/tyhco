import type { BoardDocument, BoardEdge, BoardNode } from "../../lib/types";

export const STICKY_COLORS = [
  "#FAF8F4",
  "#FEF08A",
  "#BFDBFE",
  "#BBF7D0",
  "#FED7AA",
  "#FBCFE8",
  "#E9D5FF",
];

export const ACCENT_COLORS = [
  "#FF5A36",
  "#00A8FF",
  "#00E599",
  "#FFB000",
  "#7C3AED",
  "#DC2626",
  "#14171F",
];

export function snapVal(val: number, enabled: boolean, grid = 20): number {
  return enabled ? Math.round(val / grid) * grid : Math.round(val);
}

export function edgePathSvg(
  from: { x: number; y: number; w: number; h: number },
  to: { x: number; y: number; w: number; h: number },
  style: string | undefined,
): { d: string; midX: number; midY: number } {
  const fx = from.x + from.w / 2;
  const fy = from.y + from.h / 2;
  const tx = to.x + to.w / 2;
  const ty = to.y + to.h / 2;

  if (style === "straight") {
    return {
      d: `M ${fx} ${fy} L ${tx} ${ty}`,
      midX: (fx + tx) / 2,
      midY: (fy + ty) / 2,
    };
  }
  if (style === "ortho") {
    const mx = (fx + tx) / 2;
    return {
      d: `M ${fx} ${fy} L ${mx} ${fy} L ${mx} ${ty} L ${tx} ${ty}`,
      midX: mx,
      midY: (fy + ty) / 2,
    };
  }
  const dx = Math.abs(tx - fx) * 0.45;
  const c1x = fx + (tx >= fx ? dx : -dx);
  const c2x = tx - (tx >= fx ? dx : -dx);
  return {
    d: `M ${fx} ${fy} C ${c1x} ${fy}, ${c2x} ${ty}, ${tx} ${ty}`,
    midX: (fx + tx) / 2,
    midY: (fy + ty) / 2,
  };
}

export function strokePathSvg(points: Array<[number, number]>): string {
  if (points.length === 0) return "";
  return points.map((pt, i) => `${i === 0 ? "M" : "L"} ${pt[0]} ${pt[1]}`).join(" ");
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildBoardSvg(
  board: BoardDocument,
  effectivePos: (node: BoardNode) => { x: number; y: number; w: number; h: number },
): { svg: string; width: number; height: number } {
  const nodes = board.nodes;
  const pad = 60;
  let minX = 0;
  let minY = 0;
  let maxX = 960;
  let maxY = 640;

  if (nodes.length > 0) {
    minX = Math.min(...nodes.map((n) => effectivePos(n).x)) - pad;
    minY = Math.min(...nodes.map((n) => effectivePos(n).y)) - pad;
    maxX = Math.max(...nodes.map((n) => effectivePos(n).x + effectivePos(n).w)) + pad;
    maxY = Math.max(...nodes.map((n) => effectivePos(n).y + effectivePos(n).h)) + pad;
  }

  const width = Math.max(480, Math.round(maxX - minX));
  const height = Math.max(360, Math.round(maxY - minY));

  const edgeSvg = board.edges
    .map((e: BoardEdge) => {
      const fn = nodes.find((n) => n.id === e.from);
      const tn = nodes.find((n) => n.id === e.to);
      if (!fn || !tn) return "";
      const p = edgePathSvg(effectivePos(fn), effectivePos(tn), e.style);
      const stroke = e.color || "#FF5A36";
      const dash = e.dashed ? ' stroke-dasharray="6 4"' : "";
      const marker = e.arrow !== false ? ' marker-end="url(#ccr-arrow)"' : "";
      const lbl = e.label
        ? `<text x="${p.midX}" y="${p.midY - 6}" font-family="monospace" font-size="11" fill="#14171F" text-anchor="middle">${escapeXml(e.label)}</text>`
        : "";
      return `<path d="${p.d}" fill="none" stroke="${stroke}" stroke-width="2.2"${dash}${marker} />${lbl}`;
    })
    .join("\n");

  const nodeSvg = [...nodes]
    .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
    .map((n) => {
      const box = effectivePos(n);
      const fill = n.bgColor || (n.kind === "group" ? "rgba(255,90,54,0.06)" : "#FAF8F4");
      const rx = n.shapeKind === "pill" ? 40 : n.shapeKind === "rounded" ? 14 : 3;
      return `<g transform="translate(${box.x},${box.y})">
        <rect width="${box.w}" height="${box.h}" rx="${rx}" fill="${fill}" stroke="${n.accent || "#14171F"}" stroke-width="2" />
        <rect width="${box.w}" height="5" fill="${n.accent || "#FF5A36"}" />
        <text x="12" y="26" font-family="sans-serif" font-weight="700" font-size="13" fill="#14171F">${escapeXml(n.title)}</text>
        <text x="12" y="46" font-family="sans-serif" font-size="11" fill="#4A5263">${escapeXml(n.body.slice(0, 90))}</text>
      </g>`;
    })
    .join("\n");

  const strokesSvg = (board.strokes ?? [])
    .map(
      (st) =>
        `<path d="${strokePathSvg(st.points)}" fill="none" stroke="${st.color}" stroke-width="${st.width}" stroke-opacity="${st.opacity ?? 1}" stroke-linecap="round" stroke-linejoin="round" />`,
    )
    .join("\n");

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${width} ${height}" width="${width}" height="${height}">
  <defs>
    <marker id="ccr-arrow" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto">
      <path d="M0,0 L0,6 L9,3 z" fill="#FF5A36" />
    </marker>
  </defs>
  <rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="#F3EFE6" />
  ${edgeSvg}
  ${nodeSvg}
  ${strokesSvg}
</svg>`;

  return { svg, width, height };
}

export function triggerDownloadText(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function renderBoardPngDataUrl(
  board: BoardDocument,
  effectivePos: (node: BoardNode) => { x: number; y: number; w: number; h: number },
): Promise<string> {
  const { svg, width, height } = buildBoardSvg(board, effectivePos);
  const img = new Image();
  const svgBlob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svgBlob);

  return new Promise<string>((resolve, reject) => {
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = Math.min(4096, width * 2);
      canvas.height = Math.min(4096, height * 2);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error("No se pudo crear el lienzo PNG del tablero."));
        return;
      }
      ctx.scale(canvas.width / width, canvas.height / height);
      ctx.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

export async function exportBoardAsPng(
  board: BoardDocument,
  effectivePos: (node: BoardNode) => { x: number; y: number; w: number; h: number },
): Promise<void> {
  const dataUrl = await renderBoardPngDataUrl(board, effectivePos);
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = `${board.title || "tablero"}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
