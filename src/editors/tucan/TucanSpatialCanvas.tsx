import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getEmbeddedBridge } from "../../lib/embeddedRegistry";
import { tucanApi } from "../../lib/ipc";
import { SuiteIcon } from "../../lib/icons";
import { useSuiteStore } from "../../lib/store";
import type { PlacedShapeDto, SessionSummary, SlideSummaryDto } from "../../lib/types";

const NODE_W = 360;
const NODE_H = 224;
const STORAGE_VERSION = 1;
const MIN_ZOOM = 0.14;
const MAX_ZOOM = 3.4;

interface BridgeShapeDto {
  id: number;
  name?: string;
  kind?: string;
  box?: number[];
  rotation?: number;
  text?: string;
  fill?: string;
}

interface CanvasSlide extends SlideSummaryDto {
  layout?: string;
  background?: string;
  shapesDetail?: BridgeShapeDto[];
}

export interface SpatialScene {
  slideId: number;
  slideIndex: number;
  x: number;
  y: number;
  scale: number;
  rotate: number;
  order: number;
}

interface SpatialStorage {
  version: number;
  transition?: TransitionKind;
  scenes: SpatialScene[];
}

interface ViewportState {
  x: number;
  y: number;
  zoom: number;
}

type TransitionKind = "vuelo" | "rapido" | "cine" | "corte";

const TRANSITION_OPTIONS: { id: TransitionKind; label: string }[] = [
  { id: "vuelo", label: "Vuelo suave" },
  { id: "rapido", label: "Corte rápido" },
  { id: "cine", label: "Cinemático" },
  { id: "corte", label: "Instantáneo" },
];

function normalizeTransition(value: unknown): TransitionKind {
  return TRANSITION_OPTIONS.some((option) => option.id === value)
    ? (value as TransitionKind)
    : "vuelo";
}

interface DragState {
  kind: "pan" | "scene";
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startX: number;
  startY: number;
  slideId?: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function unwrapPayload(raw: unknown): Record<string, unknown> {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const nested = obj.result ?? obj.data ?? obj;
  return nested && typeof nested === "object" ? (nested as Record<string, unknown>) : {};
}

function numberOr(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function spatialStorageKey(session: SessionSummary): string {
  return `tyhco.tucan.spatial.${session.path ?? session.id}`;
}

function defaultScene(slideIndex: number, slideId: number): SpatialScene {
  const col = slideIndex % 3;
  const row = Math.floor(slideIndex / 3);
  return {
    slideId,
    slideIndex,
    x: 160 + col * 520,
    y: 140 + row * 330 + (col === 1 ? 56 : 0),
    scale: 1.55,
    rotate: 0,
    order: slideIndex,
  };
}

function parseSpatialTransition(rawValue: string | null | undefined): TransitionKind {
  if (!rawValue) return "vuelo";
  try {
    const parsed = JSON.parse(rawValue) as SpatialStorage;
    return normalizeTransition(parsed.transition);
  } catch {
    return "vuelo";
  }
}

function parseSpatialScenes(rawValue: string | null | undefined): SpatialScene[] {
  if (!rawValue) return [];
  try {
    const parsed = JSON.parse(rawValue) as SpatialStorage;
    if (parsed.version !== STORAGE_VERSION || !Array.isArray(parsed.scenes)) return [];
    return parsed.scenes
      .map((scene) => ({
        slideId: numberOr(scene.slideId, NaN),
        slideIndex: numberOr(scene.slideIndex, 0),
        x: numberOr(scene.x, 0),
        y: numberOr(scene.y, 0),
        scale: clamp(numberOr(scene.scale, 1.55), 0.55, 4.5),
        rotate: numberOr(scene.rotate, 0),
        order: numberOr(scene.order, 0),
      }))
      .filter((scene) => Number.isFinite(scene.slideId));
  } catch {
    return [];
  }
}

function serializeSpatialScenes(scenes: SpatialScene[], transition: TransitionKind): string {
  return JSON.stringify({
    version: STORAGE_VERSION,
    transition,
    scenes: orderedScenes(scenes),
  } satisfies SpatialStorage);
}

function loadStoredState(key: string): { scenes: Record<number, SpatialScene>; transition: TransitionKind } {
  try {
    const raw = window.localStorage.getItem(key);
    return {
      scenes: Object.fromEntries(parseSpatialScenes(raw).map((scene) => [scene.slideId, scene])),
      transition: parseSpatialTransition(raw),
    };
  } catch {
    return { scenes: {}, transition: "vuelo" };
  }
}

function normalizeBridgeShape(raw: unknown): BridgeShapeDto | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;
  const id = numberOr(item.id, NaN);
  const box = Array.isArray(item.box) ? item.box.map((v) => Number(v)) : undefined;
  if (!Number.isFinite(id) || !box || box.length < 4) return null;
  return {
    id,
    name: typeof item.name === "string" ? item.name : undefined,
    kind: typeof item.kind === "string" ? item.kind : undefined,
    box,
    rotation: numberOr(item.rotation, 0),
    text: typeof item.text === "string" ? item.text : undefined,
    fill: typeof item.fill === "string" && item.fill.startsWith("#") ? item.fill : undefined,
  };
}

function normalizePlacedShape(raw: PlacedShapeDto): BridgeShapeDto {
  return {
    id: raw.id,
    kind: raw.isGroup ? "group" : "shape",
    box: [raw.x, raw.y, raw.w, raw.h],
    rotation: 0,
  };
}

async function loadLiveDeck(session: SessionSummary): Promise<{
  slides: CanvasSlide[];
  slideSize: [number, number];
  source: "wasm" | "backend";
  spatialValue?: string;
  spatialScenes: SpatialScene[];
  spatialTransition: TransitionKind;
}> {
  const bridge = getEmbeddedBridge(session.id);
  if (bridge) {
    const raw = await bridge.runPageCommand("document.inspect", {});
    const doc = unwrapPayload(raw);
    const spatialTag = (Array.isArray(doc.tags) ? doc.tags : [])
      .map((tag) => (tag && typeof tag === "object" ? (tag as Record<string, unknown>) : {}))
      .find((tag) => tag.name === "tyhco.spatial");
    const spatialValue = typeof spatialTag?.value === "string" ? spatialTag.value : undefined;
    const spatialScenes = parseSpatialScenes(spatialValue);
    const slideSizeRaw = Array.isArray(doc.slideSize) ? doc.slideSize : [960, 540];
    const slideSize: [number, number] = [
      numberOr(slideSizeRaw[0], 960),
      numberOr(slideSizeRaw[1], 540),
    ];
    const baseSlides = (Array.isArray(doc.slides) ? doc.slides : [])
      .map((rawSlide, index): CanvasSlide | null => {
        if (!rawSlide || typeof rawSlide !== "object") return null;
        const item = rawSlide as Record<string, unknown>;
        return {
          index,
          id: numberOr(item.id, index + 1),
          title: String(item.title ?? `Diapositiva ${index + 1}`),
          notes: String(item.notes ?? ""),
          hidden: Boolean(item.hidden),
          shapeCount: numberOr(item.shapes, 0),
          layout: typeof item.layout === "string" ? item.layout : undefined,
        };
      })
      .filter((slide): slide is CanvasSlide => Boolean(slide));

    const detailed = await Promise.all(
      baseSlides.map(async (slide) => {
        try {
          const detailRaw = await bridge.runPageCommand("slide.inspect", { index: slide.index });
          const detail = unwrapPayload(detailRaw);
          const shapes = (Array.isArray(detail.shapes) ? detail.shapes : [])
            .map(normalizeBridgeShape)
            .filter((shape): shape is BridgeShapeDto => Boolean(shape));
          return {
            ...slide,
            title: String(detail.title ?? slide.title),
            notes: String(detail.notes ?? slide.notes),
            hidden: Boolean(detail.hidden ?? slide.hidden),
            background:
              typeof detail.background === "string" && detail.background.startsWith("#")
                ? detail.background
                : undefined,
            shapesDetail: shapes,
            shapeCount: shapes.length || slide.shapeCount,
          } satisfies CanvasSlide;
        } catch {
          return slide;
        }
      }),
    );
    return {
      slides: detailed,
      slideSize,
      source: "wasm",
      spatialValue,
      spatialScenes,
      spatialTransition: parseSpatialTransition(spatialValue),
    };
  }

  const meta = await tucanApi.deckMeta(session.id);
  const slides = await Promise.all(
    meta.slides.map(async (slide) => {
      let shapesDetail: BridgeShapeDto[] = [];
      try {
        shapesDetail = (await tucanApi.placeSlide(session.id, slide.index)).map(normalizePlacedShape);
      } catch {
        shapesDetail = [];
      }
      return { ...slide, shapesDetail } satisfies CanvasSlide;
    }),
  );
  return {
    slides,
    slideSize: [meta.widthPt, meta.heightPt],
    source: "backend",
    spatialScenes: [],
    spatialTransition: "vuelo",
  };
}

function orderedScenes(scenes: SpatialScene[]): SpatialScene[] {
  return [...scenes].sort((a, b) => a.order - b.order || a.slideIndex - b.slideIndex);
}

function sceneCenter(scene: SpatialScene): { x: number; y: number } {
  return { x: scene.x + NODE_W / 2, y: scene.y + NODE_H / 2 };
}

function slideLabel(slide: Pick<CanvasSlide, "index" | "title">): string {
  const title = slide.title.trim();
  return title || `Escena ${String(slide.index + 1).padStart(2, "0")}`;
}

function SlideMiniature({
  slide,
  slideSize,
  large = false,
}: {
  slide: CanvasSlide;
  slideSize: [number, number];
  large?: boolean;
}) {
  const [slideW, slideH] = slideSize;
  return (
    <div
      className="ccr-tucan-slide-mini"
      data-large={large || undefined}
      style={{ background: slide.background ?? "#f7f3ea" }}
    >
      {(slide.shapesDetail ?? []).slice(0, 36).map((shape) => {
        const [x = 0, y = 0, w = 0, h = 0] = shape.box ?? [];
        const left = clamp((x / Math.max(1, slideW)) * 100, -8, 96);
        const top = clamp((y / Math.max(1, slideH)) * 100, -8, 96);
        const width = clamp((w / Math.max(1, slideW)) * 100, 0.5, 110);
        const height = clamp((h / Math.max(1, slideH)) * 100, 0.5, 110);
        return (
          <div
            key={shape.id}
            className="ccr-tucan-mini-shape"
            data-kind={shape.kind ?? "shape"}
            data-text={Boolean(shape.text) || undefined}
            style={{
              left: `${left}%`,
              top: `${top}%`,
              width: `${width}%`,
              height: `${height}%`,
              background: shape.fill ?? undefined,
              transform: shape.rotation ? `rotate(${shape.rotation}deg)` : undefined,
            }}
            title={shape.name ?? shape.text ?? shape.kind ?? "Elemento"}
          >
            {shape.text ? <span>{shape.text}</span> : null}
          </div>
        );
      })}
      {!slide.shapesDetail?.length ? (
        <div className="ccr-tucan-mini-empty">
          <span>{slideLabel(slide)}</span>
          <small>{slide.shapeCount} elementos</small>
        </div>
      ) : null}
    </div>
  );
}

function routePath(scenes: SpatialScene[]): string {
  const points = orderedScenes(scenes).map(sceneCenter);
  if (points.length < 2) return "";
  const [first, ...rest] = points;
  return [`M ${first.x} ${first.y}`, ...rest.map((p) => `L ${p.x} ${p.y}`)].join(" ");
}

function routeBounds(scenes: SpatialScene[]): { x: number; y: number; w: number; h: number } {
  if (!scenes.length) return { x: 0, y: 0, w: 960, h: 540 };
  const minX = Math.min(...scenes.map((scene) => scene.x));
  const minY = Math.min(...scenes.map((scene) => scene.y));
  const maxX = Math.max(...scenes.map((scene) => scene.x + NODE_W));
  const maxY = Math.max(...scenes.map((scene) => scene.y + NODE_H));
  return { x: minX, y: minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) };
}

function SpatialPlayer({
  scenes,
  slides,
  slideSize,
  transition,
  startIndex,
  onExit,
}: {
  scenes: SpatialScene[];
  slides: CanvasSlide[];
  slideSize: [number, number];
  transition: TransitionKind;
  startIndex: number;
  onExit: () => void;
}) {
  const slideById = useMemo(() => new Map(slides.map((slide) => [slide.id, slide])), [slides]);
  const steps = useMemo(
    () => orderedScenes(scenes).filter((scene) => !slideById.get(scene.slideId)?.hidden),
    [scenes, slideById],
  );
  const [stepIndex, setStepIndex] = useState(clamp(startIndex, 0, Math.max(0, steps.length - 1)));
  const [overview, setOverview] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState({ w: window.innerWidth, h: window.innerHeight });

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      setStageSize({ w: Math.max(1, rect.width), h: Math.max(1, rect.height) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight" || event.key === "PageDown" || event.key === " " || event.key === "Enter") {
        event.preventDefault();
        setOverview(false);
        setStepIndex((idx) => Math.min(steps.length - 1, idx + 1));
      } else if (event.key === "ArrowLeft" || event.key === "PageUp" || event.key === "Backspace") {
        event.preventDefault();
        setOverview(false);
        setStepIndex((idx) => Math.max(0, idx - 1));
      } else if (event.key.toLowerCase() === "o") {
        event.preventDefault();
        setOverview((value) => !value);
      } else if (event.key === "Escape") {
        event.preventDefault();
        setOverview(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [steps.length]);

  const current = steps[stepIndex] ?? steps[0];
  const currentSlide = current ? slideById.get(current.slideId) : undefined;
  const transform = useMemo(() => {
    const cx = stageSize.w / 2;
    const cy = stageSize.h / 2;
    if (overview || !current) {
      const bounds = routeBounds(steps);
      const zoom = clamp(
        Math.min(stageSize.w / (bounds.w + 120), stageSize.h / (bounds.h + 120)),
        0.12,
        1.35,
      );
      const worldCx = bounds.x + bounds.w / 2;
      const worldCy = bounds.y + bounds.h / 2;
      return `translate3d(${cx}px, ${cy}px, 0) scale(${zoom}) translate3d(${-worldCx}px, ${-worldCy}px, 0)`;
    }
    const center = sceneCenter(current);
    const fitZoom = Math.min(
      (stageSize.w - 56) / Math.max(1, NODE_W),
      (stageSize.h - 56) / Math.max(1, NODE_H),
    );
    const zoom = clamp(Math.min(current.scale, fitZoom), 0.12, 4.5);
    return `translate3d(${cx}px, ${cy}px, 0) rotate(${-current.rotate}deg) scale(${zoom}) translate3d(${-center.x}px, ${-center.y}px, 0)`;
  }, [current, overview, stageSize.h, stageSize.w, steps]);

  const ordered = orderedScenes(scenes);
  const path = routePath(ordered);

  return createPortal(
    <div
      ref={stageRef}
      className="ccr-tucan-player"
      data-overview={overview || undefined}
      data-transition={transition}
      role="dialog"
      aria-label="Presentación espacial de Tucán"
      onClick={(event) => {
        if ((event.target as HTMLElement).closest("button")) return;
        setOverview(false);
        setStepIndex((idx) => Math.min(steps.length - 1, idx + 1));
      }}
    >
      <div className="ccr-tucan-player-grid" />
      <div className="ccr-tucan-player-world" style={{ transform }}>
        <svg className="ccr-tucan-route-svg" aria-hidden="true">
          {path ? <path d={path} /> : null}
          {ordered.map((scene, idx) => {
            const c = sceneCenter(scene);
            return (
              <g key={scene.slideId}>
                <circle cx={c.x} cy={c.y} r="13" />
                <text x={c.x} y={c.y + 4}>{String(idx + 1).padStart(2, "0")}</text>
              </g>
            );
          })}
        </svg>
        {ordered.map((scene) => {
          const slide = slideById.get(scene.slideId);
          if (!slide) return null;
          const active = scene.slideId === current?.slideId;
          return (
            <article
              key={scene.slideId}
              className="ccr-tucan-player-node"
              data-active={active || undefined}
              data-hidden={slide.hidden || undefined}
              style={{ transform: `translate3d(${scene.x}px, ${scene.y}px, 0) rotate(${scene.rotate}deg)` }}
            >
              <header>
                <strong>{String(scene.order + 1).padStart(2, "0")}</strong>
                <span>{slideLabel(slide)}</span>
              </header>
              <SlideMiniature slide={slide} slideSize={slideSize} large />
            </article>
          );
        })}
      </div>

      <div className="ccr-tucan-player-top">
        <div>
          <SuiteIcon icon="tyhco:tucan" size={16} />
          <strong>LIENZO ESPACIAL</strong>
          <span>{overview ? "Vista general" : currentSlide ? slideLabel(currentSlide) : "Sin escenas"}</span>
        </div>
        <button type="button" onClick={onExit} aria-label="Salir de la presentación">
          <SuiteIcon icon="ph:x" size={14} />
          Salir
        </button>
      </div>

      {currentSlide?.notes ? (
        <aside className="ccr-tucan-player-notes" aria-label="Notas del orador">
          <div>
            <SuiteIcon icon="ph:note" size={13} />
            <strong>Notas del orador</strong>
          </div>
          <p>{currentSlide.notes}</p>
        </aside>
      ) : null}

      <div className="ccr-tucan-player-hud">
        <button type="button" onClick={() => setStepIndex((idx) => Math.max(0, idx - 1))}>
          <SuiteIcon icon="ph:arrow-left" size={13} />
        </button>
        <span>{String(stepIndex + 1).padStart(2, "0")} / {String(steps.length).padStart(2, "0")}</span>
        <button type="button" onClick={() => setStepIndex((idx) => Math.min(steps.length - 1, idx + 1))}>
          <SuiteIcon icon="ph:arrow-right" size={13} />
        </button>
        <button type="button" data-active={overview || undefined} onClick={() => setOverview((value) => !value)}>
          <SuiteIcon icon="ph:frame-corners" size={13} />
          O
        </button>
        <code>×{current?.scale.toFixed(2) ?? "1.00"}</code>
      </div>
    </div>,
    document.body,
  );
}

export function TucanSpatialCanvas({
  session,
  active,
  engineReady,
}: {
  session: SessionSummary;
  active: boolean;
  engineReady: boolean;
}) {
  const storageKey = useMemo(() => spatialStorageKey(session), [session]);
  const isFront = useSuiteStore(
    (s) => s.viewMode === "editor" && s.activeSessionId === session.id,
  );
  const [spatial, setSpatial] = useState<{
    key: string;
    scenes: Record<number, SpatialScene>;
    transition: TransitionKind;
  }>(() => ({
    key: storageKey,
    ...loadStoredState(storageKey),
  }));
  const [slides, setSlides] = useState<CanvasSlide[]>([]);
  const [slideSize, setSlideSize] = useState<[number, number]>([960, 540]);
  const [viewport, setViewport] = useState<ViewportState>({ x: 80, y: 64, zoom: 0.72 });
  const [selectedSlideId, setSelectedSlideId] = useState<number | null>(null);
  const [source, setSource] = useState<"wasm" | "backend">("backend");
  const [status, setStatus] = useState("Sincronizando escenas…");
  const [presenting, setPresenting] = useState<number | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const [dragging, setDragging] = useState(false);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const modelDirtyRef = useRef(false);
  const documentSpatialValueRef = useRef<string | undefined>(undefined);
  const didFitRef = useRef(false);
  const fitOverviewRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setSpatial((current) =>
      current.key === storageKey
        ? current
        : { key: storageKey, ...loadStoredState(storageKey) },
    );
  }, [storageKey]);

  useEffect(() => {
    if (spatial.key !== storageKey) return;
    try {
      window.localStorage.setItem(
        storageKey,
        serializeSpatialScenes(Object.values(spatial.scenes), spatial.transition),
      );
    } catch {
      // Local-first persistence best effort.
    }
  }, [spatial, storageKey]);

  useEffect(() => {
    if (!modelDirtyRef.current || spatial.key !== storageKey) return;
    const bridge = getEmbeddedBridge(session.id);
    if (!bridge) return;
    const timer = window.setTimeout(() => {
      const value = serializeSpatialScenes(Object.values(spatial.scenes), spatial.transition);
      if (value === documentSpatialValueRef.current) {
        modelDirtyRef.current = false;
        return;
      }
      void bridge
        .runPageCommand("document.tag.set", { name: "tyhco.spatial", value })
        .then(() => {
          documentSpatialValueRef.current = value;
          modelDirtyRef.current = false;
          setStatus("Modelo espacial guardado en el documento.");
        })
        .catch((error) => {
          modelDirtyRef.current = false;
          setStatus(`Modelo espacial local (${error instanceof Error ? error.message : String(error)}).`);
        });
    }, 650);
    return () => window.clearTimeout(timer);
  }, [session.id, spatial, storageKey]);

  const refreshDeck = useCallback(async () => {
    try {
      const loaded = await loadLiveDeck(session);
      setSlides(loaded.slides);
      setSlideSize(loaded.slideSize);
      setSource(loaded.source);
      documentSpatialValueRef.current = loaded.spatialValue;
      setStatus(
        loaded.source === "wasm"
          ? "Sincronizado con el motor WASM en vivo."
          : "Sincronizado con la sesión local del documento.",
      );
      if (loaded.source === "wasm" && loaded.slides.length > 0 && !loaded.spatialValue) {
        modelDirtyRef.current = true;
      }
      const documentScenes = new Map(loaded.spatialScenes.map((scene) => [scene.slideId, scene]));
      setSpatial((current) => {
        const nextScenes: Record<number, SpatialScene> = {};
        for (const slide of loaded.slides) {
          const stored = documentScenes.get(slide.id) ?? current.scenes[slide.id];
          const base = stored ?? defaultScene(slide.index, slide.id);
          nextScenes[slide.id] = {
            ...base,
            slideId: slide.id,
            slideIndex: slide.index,
            order: slide.index,
          };
        }
        return {
          ...current,
          scenes: nextScenes,
          transition: loaded.spatialValue ? loaded.spatialTransition : current.transition,
        };
      });
      setSelectedSlideId((current) =>
        current !== null && loaded.slides.some((slide) => slide.id === current)
          ? current
          : loaded.slides[0]?.id ?? null,
      );
      if (!didFitRef.current) {
        didFitRef.current = true;
        window.requestAnimationFrame(() => fitOverviewRef.current?.());
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    }
  }, [session]);

  useEffect(() => {
    void refreshDeck();
  }, [refreshDeck, engineReady]);

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => void refreshDeck(), 4000);
    return () => window.clearInterval(timer);
  }, [active, refreshDeck]);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      setViewport((current) => {
        const nextZoom = clamp(current.zoom * Math.exp(-event.deltaY * 0.00135), MIN_ZOOM, MAX_ZOOM);
        const worldX = (px - current.x) / current.zoom;
        const worldY = (py - current.y) / current.zoom;
        return { x: px - worldX * nextZoom, y: py - worldY * nextZoom, zoom: nextZoom };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const sceneList = useMemo(() => orderedScenes(Object.values(spatial.scenes)), [spatial.scenes]);
  const slideById = useMemo(() => new Map(slides.map((slide) => [slide.id, slide])), [slides]);
  const selectedScene = selectedSlideId !== null ? spatial.scenes[selectedSlideId] : undefined;
  const selectedSlide = selectedSlideId !== null ? slideById.get(selectedSlideId) : undefined;
  const path = routePath(sceneList);

  const updateScene = useCallback(
    (slideId: number, patch: Partial<SpatialScene>) => {
      modelDirtyRef.current = true;
      setSpatial((current) => {
        const scene = current.scenes[slideId];
        if (!scene) return current;
        return {
          ...current,
          scenes: { ...current.scenes, [slideId]: { ...scene, ...patch } },
        };
      });
    },
    [],
  );

  const goToSlide = useCallback(
    (slide: CanvasSlide) => {
      setSelectedSlideId(slide.id);
      const bridge = getEmbeddedBridge(session.id);
      if (bridge) {
        void bridge.runPageCommand("slide.go", { index: slide.index }).catch(() => undefined);
      }
    },
    [session.id],
  );

  const fitOverview = useCallback(() => {
    const el = canvasRef.current;
    if (!el || sceneList.length === 0) return;
    const rect = el.getBoundingClientRect();
    const bounds = routeBounds(sceneList);
    const zoom = clamp(
      Math.min(rect.width / (bounds.w + 140), rect.height / (bounds.h + 140)),
      MIN_ZOOM,
      1.15,
    );
    setViewport({
      x: rect.width / 2 - (bounds.x + bounds.w / 2) * zoom,
      y: rect.height / 2 - (bounds.y + bounds.h / 2) * zoom,
      zoom,
    });
  }, [sceneList]);

  useEffect(() => {
    fitOverviewRef.current = fitOverview;
  }, [fitOverview]);

  const setTransition = useCallback((transition: TransitionKind) => {
    modelDirtyRef.current = true;
    setSpatial((current) => ({ ...current, transition }));
  }, []);

  const resetLayout = useCallback(() => {
    modelDirtyRef.current = true;
    setSpatial((current) => ({
      ...current,
      scenes: Object.fromEntries(
        slides.map((slide) => [
          slide.id,
          { ...defaultScene(slide.index, slide.id), order: current.scenes[slide.id]?.order ?? slide.index },
        ]),
      ),
    }));
    window.requestAnimationFrame(() => fitOverviewRef.current?.());
  }, [slides]);

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (event.code === "Space") {
        event.preventDefault();
        setSpaceDown(true);
      }
      if (event.key.toLowerCase() === "o" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        fitOverview();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") setSpaceDown(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [active, fitOverview]);

  const moveRouteSlide = useCallback(
    async (slide: CanvasSlide, direction: -1 | 1) => {
      const target = clamp(slide.index + direction, 0, slides.length - 1);
      if (target === slide.index) return;
      const bridge = getEmbeddedBridge(session.id);
      try {
        if (bridge) {
          await bridge.runPageCommand("slide.move", { ids: [slide.id], to: target });
          setStatus(`Ruta reordenada: ${slideLabel(slide)} → paso ${String(target + 1).padStart(2, "0")}`);
          await refreshDeck();
          return;
        }
        await tucanApi.executeCommand(session.id, "slide.go", { index: target });
      } catch (error) {
        setStatus(error instanceof Error ? error.message : String(error));
      }
      modelDirtyRef.current = true;
      setSpatial((current) => {
        const ordered = orderedScenes(Object.values(current.scenes));
        const moved = ordered.findIndex((scene) => scene.slideId === slide.id);
        if (moved < 0) return current;
        const swap = clamp(moved + direction, 0, ordered.length - 1);
        [ordered[moved], ordered[swap]] = [ordered[swap], ordered[moved]];
        const next = Object.fromEntries(
          ordered.map((scene, index) => [scene.slideId, { ...scene, order: index }]),
        );
        return { ...current, scenes: next };
      });
    },
    [refreshDeck, session.id, slides.length],
  );

  const startPresentation = useCallback(
    (slideId?: number) => {
      const visible = sceneList.filter((scene) => !slideById.get(scene.slideId)?.hidden);
      const target = slideId ?? selectedSlideId ?? visible[0]?.slideId;
      const start = Math.max(0, visible.findIndex((scene) => scene.slideId === target));
      setPresenting(start);
    },
    [sceneList, selectedSlideId, slideById],
  );

  const beginPan = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.button !== 1) return;
    dragRef.current = {
      kind: "pan",
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startX: viewport.x,
      startY: viewport.y,
    };
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const beginSceneDrag = (event: React.PointerEvent<HTMLElement>, scene: SpatialScene) => {
    event.stopPropagation();
    if (event.button !== 0) return;
    setSelectedSlideId(scene.slideId);
    const slide = slideById.get(scene.slideId);
    if (slide) goToSlide(slide);
    dragRef.current = {
      kind: "scene",
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startX: scene.x,
      startY: scene.y,
      slideId: scene.slideId,
    };
    setDragging(true);
    canvasRef.current?.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startClientX;
    const dy = event.clientY - drag.startClientY;
    if (drag.kind === "pan") {
      setViewport((current) => ({ ...current, x: drag.startX + dx, y: drag.startY + dy }));
    } else if (drag.slideId !== undefined) {
      updateScene(drag.slideId, {
        x: drag.startX + dx / viewport.zoom,
        y: drag.startY + dy / viewport.zoom,
      });
    }
  };

  const endPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer may already be released.
    }
  };

  const numeric = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 });

  return (
    <div className="ccr-tucan-spatial" data-active={active || undefined}>
      <div className="ccr-tucan-spatial-toolbar">
        <div className="ccr-tucan-spatial-title">
          <SuiteIcon icon="tyhco:tucan" size={17} />
          <div>
            <strong>LIENZO ESPACIAL</strong>
            <span>Mapa infinito · cámara local · ruta sincronizada</span>
          </div>
        </div>
        <div className="ccr-tucan-spatial-actions">
          <button
            type="button"
            onClick={() => setViewport((v) => ({ ...v, zoom: clamp(v.zoom / 1.2, MIN_ZOOM, MAX_ZOOM) }))}
            aria-label="Alejar lienzo"
          >
            <SuiteIcon icon="ph:minus" size={13} />
          </button>
          <code>{Math.round(viewport.zoom * 100)}%</code>
          <button
            type="button"
            onClick={() => setViewport((v) => ({ ...v, zoom: clamp(v.zoom * 1.2, MIN_ZOOM, MAX_ZOOM) }))}
            aria-label="Acercar lienzo"
          >
            <SuiteIcon icon="ph:plus" size={13} />
          </button>
          <button type="button" onClick={fitOverview}>
            <SuiteIcon icon="ph:frame-corners" size={13} />
            Vista general
          </button>
          <button type="button" onClick={resetLayout} title="Reorganizar escenas en cuadrícula">
            <SuiteIcon icon="ph:grid-nine" size={13} />
            Reorganizar
          </button>
          <label className="ccr-tucan-transition" title="Efecto de transición de cámara">
            <SuiteIcon icon="ph:magic-wand" size={13} />
            <select
              value={spatial.transition}
              onChange={(event) => setTransition(normalizeTransition(event.target.value))}
              aria-label="Efecto de transición de cámara"
            >
              {TRANSITION_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="ccr-tucan-primary" onClick={() => startPresentation()}>
            <SuiteIcon icon="ph:play" size={13} />
            Presentar
          </button>
        </div>
      </div>

      <div className="ccr-tucan-spatial-body">
        <div
          ref={canvasRef}
          className="ccr-tucan-canvas"
          data-panning={dragging || spaceDown || undefined}
          onPointerDown={beginPan}
          onPointerMove={onPointerMove}
          onPointerUp={endPointer}
          onPointerCancel={endPointer}
          style={{
            backgroundSize: `${48 * viewport.zoom}px ${48 * viewport.zoom}px`,
            backgroundPosition: `${viewport.x}px ${viewport.y}px`,
          }}
        >
          <div
            className="ccr-tucan-world"
            style={{ transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.zoom})` }}
          >
            <svg className="ccr-tucan-route-svg" aria-hidden="true">
              {path ? <path d={path} /> : null}
              {sceneList.map((scene, index) => {
                const next = sceneList[index + 1];
                if (!next) return null;
                const a = sceneCenter(scene);
                const b = sceneCenter(next);
                const midX = (a.x + b.x) / 2;
                const midY = (a.y + b.y) / 2;
                return (
                  <g key={`${scene.slideId}-label`}>
                    <circle cx={midX} cy={midY} r="15" />
                    <text x={midX} y={midY + 4}>{String(index + 1).padStart(2, "0")}</text>
                  </g>
                );
              })}
            </svg>
            {sceneList.map((scene) => {
              const slide = slideById.get(scene.slideId);
              if (!slide) return null;
              return (
                <article
                  key={scene.slideId}
                  className="ccr-tucan-scene"
                  data-selected={selectedSlideId === scene.slideId || undefined}
                  data-hidden={slide.hidden || undefined}
                  style={{ transform: `translate3d(${scene.x}px, ${scene.y}px, 0) rotate(${scene.rotate}deg)` }}
                  onPointerDown={(event) => beginSceneDrag(event, scene)}
                  onDoubleClick={() => startPresentation(scene.slideId)}
                >
                  <header>
                    <strong>{String(scene.order + 1).padStart(2, "0")}</strong>
                    <span title={slideLabel(slide)}>{slideLabel(slide)}</span>
                    <code>×{scene.scale.toFixed(2)}</code>
                    <div className="ccr-tucan-node-tools">
                      <button
                        type="button"
                        aria-label="Subir escena en la ruta"
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={() => void moveRouteSlide(slide, -1)}
                      >
                        <SuiteIcon icon="ph:arrow-up" size={11} />
                      </button>
                      <button
                        type="button"
                        aria-label="Bajar escena en la ruta"
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={() => void moveRouteSlide(slide, 1)}
                      >
                        <SuiteIcon icon="ph:arrow-down" size={11} />
                      </button>
                    </div>
                  </header>
                  <SlideMiniature slide={slide} slideSize={slideSize} />
                  <footer>
                    <span>{slide.shapeCount} elementos</span>
                    {slide.hidden ? <SuiteIcon icon="ph:eye-slash" size={12} /> : <SuiteIcon icon="ph:eye" size={12} />}
                  </footer>
                </article>
              );
            })}
          </div>
          <div className="ccr-tucan-canvas-hint">
            <SuiteIcon icon="ph:hand" size={12} />
            Arrastra el fondo o mantén Espacio para paneo · rueda para zoom · doble clic en una escena para presentar
          </div>
        </div>

        <aside className="ccr-tucan-route-panel" aria-label="Ruta del lienzo espacial">
          <div className="ccr-tucan-route-head">
            <div>
              <SuiteIcon icon="ph:list-numbers" size={15} />
              <strong>Ruta de cámara</strong>
            </div>
            <code>{String(slides.length).padStart(2, "0")}</code>
          </div>
          <div className="ccr-tucan-route-list">
            {slides.map((slide) => {
              const routeIndex = sceneList.findIndex((item) => item.slideId === slide.id);
              return (
                <div
                  key={slide.id}
                  className="ccr-tucan-route-item"
                  data-selected={selectedSlideId === slide.id || undefined}
                  data-hidden={slide.hidden || undefined}
                >
                  <button type="button" className="ccr-tucan-route-main" onClick={() => goToSlide(slide)}>
                    <strong>{String(routeIndex + 1).padStart(2, "0")}</strong>
                    <span>{slideLabel(slide)}</span>
                  </button>
                  <div className="ccr-tucan-route-tools">
                    <button type="button" onClick={() => void moveRouteSlide(slide, -1)} aria-label="Subir escena">
                      <SuiteIcon icon="ph:arrow-up" size={12} />
                    </button>
                    <button type="button" onClick={() => void moveRouteSlide(slide, 1)} aria-label="Bajar escena">
                      <SuiteIcon icon="ph:arrow-down" size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {selectedScene && selectedSlide ? (
            <div className="ccr-tucan-scene-inspector">
              <div className="ccr-tucan-route-head">
                <div>
                  <SuiteIcon icon="ph:sliders-horizontal" size={15} />
                  <strong>Escena seleccionada</strong>
                </div>
              </div>
              <label>
                <span>Título</span>
                <strong>{slideLabel(selectedSlide)}</strong>
              </label>
              <div className="ccr-tucan-telemetry">
                <span>X <code>{numeric.format(selectedScene.x)}</code></span>
                <span>Y <code>{numeric.format(selectedScene.y)}</code></span>
                <span>Zoom <code>{selectedScene.scale.toFixed(2)}×</code></span>
                <span>Rot <code>{Math.round(selectedScene.rotate)}°</code></span>
              </div>
              <div className="ccr-tucan-control-grid">
                <button type="button" onClick={() => updateScene(selectedScene.slideId, { scale: clamp(selectedScene.scale - 0.15, 0.55, 4.5) })}>
                  <SuiteIcon icon="ph:minus" size={12} /> Zoom
                </button>
                <button type="button" onClick={() => updateScene(selectedScene.slideId, { scale: clamp(selectedScene.scale + 0.15, 0.55, 4.5) })}>
                  <SuiteIcon icon="ph:plus" size={12} /> Zoom
                </button>
                <button type="button" onClick={() => updateScene(selectedScene.slideId, { rotate: selectedScene.rotate - 15 })}>
                  <SuiteIcon icon="ph:arrow-counter-clockwise" size={12} /> 15°
                </button>
                <button type="button" onClick={() => updateScene(selectedScene.slideId, { rotate: selectedScene.rotate + 15 })}>
                  <SuiteIcon icon="ph:arrow-clockwise" size={12} /> 15°
                </button>
              </div>
              <button type="button" className="ccr-tucan-primary" onClick={() => startPresentation(selectedSlide.id)}>
                <SuiteIcon icon="ph:play" size={13} /> Presentar desde aquí
              </button>
            </div>
          ) : null}
          <div className="ccr-tucan-spatial-status">
            <span>{status}</span>
            <code>{source === "wasm" ? "WASM" : "LOCAL"}</code>
          </div>
        </aside>
      </div>

      {presenting !== null && isFront ? (
        <SpatialPlayer
          scenes={sceneList}
          slides={slides}
          slideSize={slideSize}
          transition={spatial.transition}
          startIndex={presenting}
          onExit={() => setPresenting(null)}
        />
      ) : null}
    </div>
  );
}
