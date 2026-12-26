import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  buildDraftKey,
  deleteDraft,
  findLatestDraftForModule,
  loadDraft,
  saveDraft,
  type AutosaveDraft,
} from "../../lib/autosave";
import { MODULES_META, SuiteIcon } from "../../lib/icons";
import {
  extractFromJsonDocument,
  extractWorkspaceFile,
  WORKSPACE_OPEN_ACCEPT,
  type WorkspaceFileExtract,
} from "../../lib/fileImport";
import {
  boardApi,
  formatIpcError,
  isTauriRuntime,
  listSessions,
  pickOpenFilePath,
  readTextFileLocal,
} from "../../lib/ipc";
import { useSuiteStore } from "../../lib/store";
import { SaveAsMenu } from "../../components/SaveAsMenu";
import type {
  BoardDocument,
  BoardEdge,
  BoardNode,
  BoardNodeKind,
  ChecklistItem,
  ModuleKind,
  SessionSummary,
} from "../../lib/types";
import { buildBoardImport, mergeBoardImport } from "./boardImport";
import {
  ACCENT_COLORS,
  STICKY_COLORS,
  buildBoardSvg,
  edgePathSvg,
  exportBoardAsPng,
  renderBoardPngDataUrl,
  snapVal,
  strokePathSvg,
  triggerDownloadText,
} from "./boardUtils";
import {
  exportCompatibilityCopy,
  type CompatibilityItem,
  type CompatibilityTable,
} from "../../lib/compatibilityExport";

interface BoardEditorProps {
  session: SessionSummary;
}

type RibbonTab = "inicio" | "insertar" | "conectar" | "organizar" | "exportar";
type BoardTool = "select" | "pan" | "connect" | "pen" | "highlighter";
type ResizeDir = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

export function BoardEditor({ session }: BoardEditorProps) {
  const [board, setBoard] = useState<BoardDocument | null>(null);
  const [ribbonTab, setRibbonTab] = useState<RibbonTab>("inicio");
  const [tool, setTool] = useState<BoardTool>("select");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const [snapGrid, setSnapGrid] = useState<boolean>(true);
  const [penColor, setPenColor] = useState<string>("#FF5A36");
  const [edgeStyle, setEdgeStyle] = useState<"curve" | "straight" | "ortho">("curve");
  const [edgeDashed, setEdgeDashed] = useState<boolean>(false);

  const [dragOverrides, setDragOverrides] = useState<Record<string, { x: number; y: number; w: number; h: number }>>({});
  const [panOffset, setPanOffset] = useState<{ x: number; y: number } | null>(null);
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [activeStrokePts, setActiveStrokePts] = useState<Array<[number, number]>>([]);
  const [clipboardNodes, setClipboardNodes] = useState<BoardNode[]>([]);
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [newCheckInputs, setNewCheckInputs] = useState<Record<string, string>>({});
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(
    () => typeof window !== "undefined" && window.matchMedia("(max-width: 640px)").matches,
  );
  const [mobileBoardMode, setMobileBoardMode] = useState<"cards" | "canvas">("cards");
  const mobileAutoFittedRef = useRef<boolean>(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 640px)");
    const onChange = (ev: MediaQueryListEvent) => setIsMobileViewport(ev.matches);
    setIsMobileViewport(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const workspaceFileInputRef = useRef<HTMLInputElement | null>(null);
  const autosaveDebounceRef = useRef<number | null>(null);
  const hasMutatedRef = useRef(false);
  const [recoverableDraft, setRecoverableDraft] = useState<AutosaveDraft | null>(null);

  const autosaveEnabled = useSuiteStore((s) => s.autosaveEnabled);
  const draftNoticeEnabled = useSuiteStore((s) => s.draftNoticeEnabled);
  const setDraftNoticeEnabled = useSuiteStore((s) => s.setDraftNoticeEnabled);
  const setAutosaveState = useSuiteStore((s) => s.setAutosaveState);
  const openFilePath = useSuiteStore((s) => s.openFilePath);
  const openFileDialog = useSuiteStore((s) => s.openFileDialog);
  const extractLocalFile = useSuiteStore((s) => s.extractLocalFile);
  const saveActiveSession = useSuiteStore((s) => s.saveActiveSession);
  const activateModuleChannel = useSuiteStore((s) => s.activateModuleChannel);
  const openMarkdownInYiguirro = useSuiteStore((s) => s.openMarkdownInYiguirro);

  const draftKey = useMemo(
    () => buildDraftKey("board", session.id, session.path),
    [session.id, session.path],
  );

  const persistBoardDraft = useCallback(
    async (doc: BoardDocument) => {
      if (!useSuiteStore.getState().autosaveEnabled) return;
      useSuiteStore.getState().setAutosaveState("saving");
      try {
        const nowIso = new Date().toISOString();
        await saveDraft({
          key: draftKey,
          sessionId: session.id,
          module: "board",
          title: doc.title || session.title,
          path: session.path,
          updatedAt: nowIso,
          content: JSON.stringify(doc),
          contentFormat: "board-json",
        });
        setAutosaveState("saved", session.id, nowIso);
      } catch {
        setAutosaveState("error");
      }
    },
    [draftKey, session.id, session.path, session.title, setAutosaveState],
  );

  const refreshBoard = useCallback(async () => {
    try {
      const doc = (await boardApi.inspect(session.id)) as BoardDocument;
      setBoard(doc);
      if (hasMutatedRef.current && useSuiteStore.getState().autosaveEnabled) {
        if (autosaveDebounceRef.current !== null) {
          window.clearTimeout(autosaveDebounceRef.current);
        }
        autosaveDebounceRef.current = window.setTimeout(() => {
          autosaveDebounceRef.current = null;
          void persistBoardDraft(doc);
        }, 2000);
      }
    } catch (err) {
      useSuiteStore.setState({ lastError: formatIpcError(err) });
    }
  }, [persistBoardDraft, session.id]);

  useEffect(() => {
    void refreshBoard();
  }, [refreshBoard]);

  useEffect(() => {
    void (async () => {
      const exact = await loadDraft(draftKey);
      if (exact && exact.contentFormat === "board-json" && exact.content.trim()) {
        setRecoverableDraft(exact);
        return;
      }
      if (!session.path) {
        const latest = await findLatestDraftForModule("board", draftKey);
        if (latest && latest.contentFormat === "board-json" && latest.content.trim()) {
          setRecoverableDraft(latest);
        }
      }
    })();
    return () => {
      if (autosaveDebounceRef.current !== null) {
        window.clearTimeout(autosaveDebounceRef.current);
        autosaveDebounceRef.current = null;
      }
    };
  }, [draftKey, session.path]);

  useEffect(() => {
    if (!autosaveEnabled) return;
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && hasMutatedRef.current && board) {
        void persistBoardDraft(board);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [autosaveEnabled, board, persistBoardDraft]);

  const execBoard = useCallback(
    async (command: string, params?: unknown) => {
      try {
        if (command !== "board.inspect" && command !== "board.exportMarkdown") {
          hasMutatedRef.current = true;
        }
        const res = await boardApi.executeCommand(session.id, command, params ?? {});
        await refreshBoard();
        const list = await listSessions();
        useSuiteStore.setState({ sessions: list.sessions });
        return res;
      } catch (err) {
        useSuiteStore.setState({ lastError: formatIpcError(err) });
        return null;
      }
    },
    [refreshBoard, session.id],
  );

  const handleRestoreBoardDraft = async () => {
    if (!recoverableDraft) return;
    try {
      const parsed = JSON.parse(recoverableDraft.content) as BoardDocument;
      hasMutatedRef.current = false;
      await execBoard("board.loadDocument", parsed);
      setAutosaveState("saved", session.id, recoverableDraft.updatedAt);
    } catch (err) {
      useSuiteStore.setState({ lastError: formatIpcError(err) });
    }
    setRecoverableDraft(null);
  };

  const handleDiscardBoardDraft = () => {
    if (recoverableDraft) {
      void deleteDraft(recoverableDraft.key);
    }
    setRecoverableDraft(null);
  };

  const vp = board?.viewport ?? { x: 0, y: 0, zoom: 1 };
  const effectivePanX = panOffset?.x ?? vp.x;
  const effectivePanY = panOffset?.y ?? vp.y;

  const effectiveBox = useCallback(
    (node: BoardNode) => {
      const ov = dragOverrides[node.id];
      return ov ?? { x: node.x, y: node.y, w: node.w, h: node.h };
    },
    [dragOverrides],
  );

  const addNode = async (
    kind: BoardNodeKind,
    opts?: { shapeKind?: string; bgColor?: string; linkedModuleOverride?: ModuleKind },
  ) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const centerX = rect ? (rect.width / 2 - effectivePanX) / vp.zoom - 130 : 180;
    const centerY = rect ? (rect.height / 2 - effectivePanY) / vp.zoom - 70 : 140;
    const jitter = ((board?.nodes.length ?? 0) % 5) * 24;
    const x = snapVal(centerX + jitter, snapGrid);
    const y = snapVal(centerY + jitter, snapGrid);

    const defaults: Record<BoardNodeKind, { title: string; body: string; accent: string; w: number; h: number }> = {
      note: { title: "Nota técnica", body: "Escribe aquí notas o decisiones.", accent: "#FF5A36", w: 250, h: 150 },
      task: { title: "Nueva tarea", body: "Pendiente por validar.", accent: "#00E599", w: 260, h: 130 },
      checklist: { title: "Checklist operativo", body: "Pasos del flujo:", accent: "#00E599", w: 280, h: 200 },
      fileLink: { title: "Archivo de la suite", body: "Portal directo al editor completo.", accent: "#00A8FF", w: 270, h: 150 },
      metric: { title: "KPI / Indicador", body: "100% local-first · 0 nube", accent: "#FFB000", w: 240, h: 120 },
      group: { title: "Marco / Sección", body: "", accent: "#FF5A36", w: 540, h: 360 },
      shape: { title: "Proceso", body: "", accent: "#00A8FF", w: 180, h: 100 },
      text: { title: "Título de sección", body: "Texto libre en lienzo", accent: "#14171F", w: 240, h: 90 },
      image: { title: "Imagen", body: "", accent: "#FFB000", w: 300, h: 220 },
    };

    const def = defaults[kind];
    let linkedPath: string | null = null;
    let linkedModule: ModuleKind | null = opts?.linkedModuleOverride ?? null;
    let title = def.title;
    let accent = linkedModule ? MODULES_META[linkedModule].accent : def.accent;

    if (kind === "fileLink" && !opts?.linkedModuleOverride) {
      if (isTauriRuntime()) {
        linkedPath = await pickOpenFilePath();
        if (linkedPath) {
          title = linkedPath.split(/[\\/]/).pop() ?? title;
        }
      } else {
        linkedModule = "yiguirro";
        title = "Informe Yigüirro (.docx)";
        accent = MODULES_META.yiguirro.accent;
      }
    }

    const checklist: ChecklistItem[] =
      kind === "checklist"
        ? [
            { id: `c-${Date.now()}-1`, text: "Revisar contenido principal", done: false },
            { id: `c-${Date.now()}-2`, text: "Validar exportación final", done: false },
          ]
        : [];

    const created = (await execBoard("board.addNode", {
      kind,
      title,
      body: def.body,
      x,
      y,
      w: def.w,
      h: def.h,
      accent,
      linkedPath,
      linkedModule,
      shapeKind: opts?.shapeKind,
      bgColor: opts?.bgColor ?? (kind === "note" ? "#FEF08A" : undefined),
      checklist,
    })) as BoardNode | null;

    if (created?.id) {
      setSelectedIds([created.id]);
      setSelectedEdgeId(null);
      setTool("select");
    }
  };

  const handleImageFileSelected = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== "string") return;
      await execBoard("board.addNode", {
        kind: "image",
        title: file.name,
        body: `${Math.round(file.size / 1024)} KB`,
        x: 180,
        y: 160,
        w: 320,
        h: 240,
        accent: "#FFB000",
        imageDataUrl: reader.result,
      });
    };
    reader.readAsDataURL(file);
  };

  const applyWorkspaceExtract = async (extract: WorkspaceFileExtract) => {
    if (!board) return;
    const imported = buildBoardImport(extract);
    const merged = mergeBoardImport(board, imported);
    hasMutatedRef.current = true;
    await execBoard("board.loadDocument", merged);
    setSelectedIds(imported.nodes.map((node) => node.id));
    useSuiteStore.setState({ statusMessage: imported.summary });
  };

  const handleImportWorkspaceClick = async () => {
    if (!isTauriRuntime()) {
      workspaceFileInputRef.current?.click();
      return;
    }
    try {
      const path = await pickOpenFilePath();
      if (!path) return;
      const lower = path.toLowerCase();
      const extract =
        lower.endsWith(".json") || lower.endsWith(".ccrbi") || lower.endsWith(".ccrboard")
          ? await (async () => {
              const text = await readTextFileLocal(path);
              return extractFromJsonDocument(
                path.split(/[\\/]/).pop() || "archivo.json",
                text,
                JSON.parse(text),
                path,
              );
            })()
          : await extractWorkspaceFile(path);
      await applyWorkspaceExtract(extract);
    } catch (err) {
      useSuiteStore.setState({ lastError: formatIpcError(err) });
    }
  };

  const handleWorkspaceFileSelected = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    void (async () => {
      try {
        const extract = await extractLocalFile(file);
        await applyWorkspaceExtract(extract);
      } catch (err) {
        useSuiteStore.setState({ lastError: formatIpcError(err) });
      }
    })();
  };

  const zoomToFit = useCallback(() => {
    if (!board || board.nodes.length === 0 || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const minX = Math.min(...board.nodes.map((n) => n.x));
    const minY = Math.min(...board.nodes.map((n) => n.y));
    const maxX = Math.max(...board.nodes.map((n) => n.x + n.w));
    const maxY = Math.max(...board.nodes.map((n) => n.y + n.h));
    const bw = Math.max(200, maxX - minX + 80);
    const bh = Math.max(200, maxY - minY + 80);
    const minZoom = isMobileViewport ? 0.15 : 0.3;
    const nextZoom = Math.max(minZoom, Math.min(1.5, Math.min(rect.width / bw, rect.height / bh)));
    const nextX = rect.width / 2 - ((minX + maxX) / 2) * nextZoom;
    const nextY = rect.height / 2 - ((minY + maxY) / 2) * nextZoom;
    void execBoard("board.setViewport", { x: nextX, y: nextY, zoom: nextZoom });
  }, [board, execBoard, isMobileViewport]);

  // Auto-fit entire board into mobile viewport width when entering canvas mode
  useEffect(() => {
    if (!isMobileViewport || mobileBoardMode !== "canvas") {
      mobileAutoFittedRef.current = false;
      return;
    }
    if (!board || board.nodes.length === 0 || mobileAutoFittedRef.current) return;
    const raf = window.requestAnimationFrame(() => {
      if (canvasRef.current && !mobileAutoFittedRef.current) {
        mobileAutoFittedRef.current = true;
        zoomToFit();
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [board, isMobileViewport, mobileBoardMode, zoomToFit]);

  const jumpToNode = (node: BoardNode) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const nx = rect.width / 2 - (node.x + node.w / 2) * vp.zoom;
    const ny = rect.height / 2 - (node.y + node.h / 2) * vp.zoom;
    setSelectedIds([node.id]);
    void execBoard("board.setViewport", { x: nx, y: ny });
  };

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      const isEditingText =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT";

      const mod = ev.ctrlKey || ev.metaKey;
      if (mod && ev.key.toLowerCase() === "f") {
        ev.preventDefault();
        setSearchOpen((v) => !v);
        return;
      }
      if (isEditingText) return;

      if (mod && ev.key.toLowerCase() === "z") {
        ev.preventDefault();
        void execBoard(ev.shiftKey ? "board.redo" : "board.undo");
      } else if (mod && ev.key.toLowerCase() === "y") {
        ev.preventDefault();
        void execBoard("board.redo");
      } else if (mod && ev.key.toLowerCase() === "d" && selectedIds[0]) {
        ev.preventDefault();
        for (const id of selectedIds) {
          void execBoard("board.duplicateNode", { id });
        }
      } else if (mod && ev.key.toLowerCase() === "c" && selectedIds.length > 0 && board) {
        const picked = board.nodes.filter((n) => selectedIds.includes(n.id));
        setClipboardNodes(picked);
      } else if (mod && ev.key.toLowerCase() === "v" && clipboardNodes.length > 0) {
        ev.preventDefault();
        for (const n of clipboardNodes) {
          void execBoard("board.addNode", {
            kind: n.kind,
            title: n.title,
            body: n.body,
            x: n.x + 36,
            y: n.y + 36,
            w: n.w,
            h: n.h,
            accent: n.accent,
            shapeKind: n.shapeKind,
            bgColor: n.bgColor,
            checklist: n.checklist,
            linkedPath: n.linkedPath,
            linkedModule: n.linkedModule,
            imageDataUrl: n.imageDataUrl,
          });
        }
      } else if ((ev.key === "Delete" || ev.key === "Backspace") && (selectedIds.length > 0 || selectedEdgeId)) {
        ev.preventDefault();
        if (selectedEdgeId) {
          void execBoard("board.disconnect", { id: selectedEdgeId });
          setSelectedEdgeId(null);
        } else {
          for (const id of selectedIds) {
            void execBoard("board.deleteNode", { id });
          }
          setSelectedIds([]);
        }
      } else if (ev.key.toLowerCase() === "v" && !mod) {
        setTool("select");
      } else if (ev.key.toLowerCase() === "h" && !mod) {
        setTool("pan");
      } else if (ev.key.toLowerCase() === "c" && !mod) {
        setTool("connect");
        setConnectFrom(null);
      } else if (ev.key.toLowerCase() === "p" && !mod) {
        setTool("pen");
      } else if (ev.shiftKey && ev.key === "!") {
        zoomToFit();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [board, clipboardNodes, execBoard, selectedEdgeId, selectedIds, zoomToFit]);

  const toWorldPoint = (clientX: number, clientY: number): [number, number] => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const lx = rect ? clientX - rect.left : clientX;
    const ly = rect ? clientY - rect.top : clientY;
    return [Math.round((lx - effectivePanX) / vp.zoom), Math.round((ly - effectivePanY) / vp.zoom)];
  };

  const startCardDrag = (node: BoardNode, ev: React.PointerEvent<HTMLDivElement>) => {
    const target = ev.target as HTMLElement;
    if (
      target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.tagName === "BUTTON" ||
      target.dataset.resize
    ) {
      return;
    }
    ev.stopPropagation();
    setSelectedEdgeId(null);

    if (tool === "connect") {
      if (!connectFrom) {
        setConnectFrom(node.id);
      } else if (connectFrom !== node.id) {
        void execBoard("board.connect", {
          from: connectFrom,
          to: node.id,
          style: edgeStyle,
          dashed: edgeDashed,
          arrow: true,
        });
        setConnectFrom(null);
        setTool("select");
      }
      return;
    }

    if (tool === "pan") return;

    const alreadySelected = selectedIds.includes(node.id);
    let dragIds = alreadySelected ? selectedIds : [node.id];
    if (ev.shiftKey) {
      dragIds = alreadySelected
        ? selectedIds.filter((id) => id !== node.id)
        : [...selectedIds, node.id];
      setSelectedIds(dragIds);
    } else if (!alreadySelected) {
      setSelectedIds([node.id]);
    }

    if (node.locked || !board) return;

    const zoom = vp.zoom;
    const startX = ev.clientX;
    const startY = ev.clientY;
    const originals = new Map<string, BoardNode>();
    for (const id of dragIds) {
      const found = board.nodes.find((n) => n.id === id);
      if (found && !found.locked) originals.set(id, found);
    }

    let latestMap: Record<string, { x: number; y: number; w: number; h: number }> = {};

    const onMove = (moveEv: PointerEvent) => {
      const dx = (moveEv.clientX - startX) / zoom;
      const dy = (moveEv.clientY - startY) / zoom;
      const next: Record<string, { x: number; y: number; w: number; h: number }> = {};
      originals.forEach((orig, id) => {
        next[id] = {
          x: snapVal(orig.x + dx, snapGrid),
          y: snapVal(orig.y + dy, snapGrid),
          w: orig.w,
          h: orig.h,
        };
      });
      latestMap = next;
      setDragOverrides(next);
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setDragOverrides({});
      for (const [id, box] of Object.entries(latestMap)) {
        const orig = originals.get(id);
        if (orig && (orig.x !== box.x || orig.y !== box.y)) {
          void execBoard("board.moveNode", { id, x: box.x, y: box.y });
        }
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startResize = (node: BoardNode, dir: ResizeDir, ev: React.PointerEvent<HTMLDivElement>) => {
    ev.stopPropagation();
    ev.preventDefault();
    if (node.locked) return;

    const zoom = vp.zoom;
    const startX = ev.clientX;
    const startY = ev.clientY;
    let latest = { x: node.x, y: node.y, w: node.w, h: node.h };

    const onMove = (moveEv: PointerEvent) => {
      const dx = (moveEv.clientX - startX) / zoom;
      const dy = (moveEv.clientY - startY) / zoom;
      let { x, y, w, h } = node;
      if (dir.includes("e")) w = Math.max(90, snapVal(node.w + dx, snapGrid));
      if (dir.includes("s")) h = Math.max(54, snapVal(node.h + dy, snapGrid));
      if (dir.includes("w")) {
        const nextW = Math.max(90, snapVal(node.w - dx, snapGrid));
        x = node.x + (node.w - nextW);
        w = nextW;
      }
      if (dir.includes("n")) {
        const nextH = Math.max(54, snapVal(node.h - dy, snapGrid));
        y = node.y + (node.h - nextH);
        h = nextH;
      }
      latest = { x, y, w, h };
      setDragOverrides({ [node.id]: latest });
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setDragOverrides({});
      if (latest.x !== node.x || latest.y !== node.y || latest.w !== node.w || latest.h !== node.h) {
        void execBoard("board.updateNode", { id: node.id, ...latest });
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleCanvasPointerDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!board) return;
    setSelectedEdgeId(null);

    if (tool === "pen" || tool === "highlighter") {
      const pts: Array<[number, number]> = [toWorldPoint(ev.clientX, ev.clientY)];
      setActiveStrokePts(pts);
      const isHighlight = tool === "highlighter";

      const onMove = (moveEv: PointerEvent) => {
        const nextPt = toWorldPoint(moveEv.clientX, moveEv.clientY);
        const prev = pts.at(-1);
        if (!prev || Math.hypot(nextPt[0] - prev[0], nextPt[1] - prev[1]) >= 3) {
          pts.push(nextPt);
          setActiveStrokePts([...pts]);
        }
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        setActiveStrokePts([]);
        if (pts.length >= 2) {
          void execBoard("board.addStroke", {
            color: penColor,
            width: isHighlight ? 14 : 3.2,
            opacity: isHighlight ? 0.34 : 1,
            points: pts,
          });
        }
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      return;
    }

    const shouldPan =
      tool === "pan" ||
      ev.button === 1 ||
      ev.altKey ||
      (ev.pointerType === "touch" && tool === "select");
    if (shouldPan) {
      const startX = ev.clientX;
      const startY = ev.clientY;
      let vx = vp.x;
      let vy = vp.y;

      const onMove = (moveEv: PointerEvent) => {
        vx = vp.x + (moveEv.clientX - startX);
        vy = vp.y + (moveEv.clientY - startY);
        setPanOffset({ x: vx, y: vy });
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        setPanOffset(null);
        if (vx !== vp.x || vy !== vp.y) {
          void execBoard("board.setViewport", { x: vx, y: vy });
        }
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      return;
    }

    // Marquee selection
    setSelectedIds([]);
    const sx = ev.clientX;
    const sy = ev.clientY;
    let cur = { x0: sx, y0: sy, x1: sx, y1: sy };
    setMarquee(cur);

    const onMove = (moveEv: PointerEvent) => {
      cur = { x0: sx, y0: sy, x1: moveEv.clientX, y1: moveEv.clientY };
      setMarquee(cur);
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setMarquee(null);
      const minScreenX = Math.min(cur.x0, cur.x1);
      const maxScreenX = Math.max(cur.x0, cur.x1);
      const minScreenY = Math.min(cur.y0, cur.y1);
      const maxScreenY = Math.max(cur.y0, cur.y1);
      if (maxScreenX - minScreenX > 6 || maxScreenY - minScreenY > 6) {
        const [wx0, wy0] = toWorldPoint(minScreenX, minScreenY);
        const [wx1, wy1] = toWorldPoint(maxScreenX, maxScreenY);
        const hits = board.nodes
          .filter((n) => n.x + n.w >= wx0 && n.x <= wx1 && n.y + n.h >= wy0 && n.y <= wy1)
          .map((n) => n.id);
        setSelectedIds(hits);
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleWheel = (ev: React.WheelEvent<HTMLDivElement>) => {
    if (!ev.ctrlKey && Math.abs(ev.deltaY) < 40) return;
    if (ev.ctrlKey) ev.preventDefault();
    if (!canvasRef.current) return;
    const factor = ev.deltaY < 0 ? 1.1 : 0.91;
    const nextZoom = Math.max(0.25, Math.min(2.4, Number((vp.zoom * factor).toFixed(2))));
    const rect = canvasRef.current.getBoundingClientRect();
    const cx = ev.clientX - rect.left;
    const cy = ev.clientY - rect.top;
    const nextX = cx - ((cx - effectivePanX) / vp.zoom) * nextZoom;
    const nextY = cy - ((cy - effectivePanY) / vp.zoom) * nextZoom;
    void execBoard("board.setViewport", { x: nextX, y: nextY, zoom: nextZoom });
  };

  const primarySelected = useMemo(
    () => (selectedIds.length === 1 ? board?.nodes.find((n) => n.id === selectedIds[0]) ?? null : null),
    [board, selectedIds],
  );

  const selectedEdge: BoardEdge | null = useMemo(
    () => (selectedEdgeId ? board?.edges.find((e) => e.id === selectedEdgeId) ?? null : null),
    [board, selectedEdgeId],
  );

  const sortedNodes = useMemo(
    () => [...(board?.nodes ?? [])].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0)),
    [board],
  );

  const searchMatches = useMemo(() => {
    if (!board || !searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase();
    return board.nodes.filter(
      (n) => n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q),
    );
  }, [board, searchQuery]);

  const sendBoardToYiguirro = async () => {
    const res = (await execBoard("board.exportMarkdown")) as { markdown?: string } | null;
    if (res?.markdown && board) {
      await openMarkdownInYiguirro(board.title, res.markdown);
    }
  };

  const handleExportCompatible = async (preferredExt?: string) => {
    if (!board) return;
    try {
      const markdownRes = (await execBoard("board.exportMarkdown")) as
        | { markdown?: string }
        | null;
      const markdown = markdownRes?.markdown ?? `# ${board.title}`;
      const sortedNodes = [...board.nodes].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
      const nodeTitles = new Map(board.nodes.map((node) => [node.id, node.title]));
      const tables: CompatibilityTable[] = [
        {
          name: "Elementos",
          columns: ["ID", "Tipo", "Título", "Contenido", "X", "Y", "Ancho", "Alto", "Módulo", "Archivo"],
          rows: sortedNodes.map((node) => ({
            ID: node.id,
            Tipo: node.kind,
            Título: node.title,
            Contetyhco: node.body,
            X: Math.round(node.x),
            Y: Math.round(node.y),
            Ancho: Math.round(node.w),
            Alto: Math.round(node.h),
            Módulo: node.linkedModule ?? "",
            Archivo: node.linkedPath ?? "",
          })),
        },
        {
          name: "Conexiones",
          columns: ["ID", "Origen", "Destino", "Etiqueta", "Estilo"],
          rows: board.edges.map((edge) => ({
            ID: edge.id,
            Origen: nodeTitles.get(edge.from) ?? edge.from,
            Destino: nodeTitles.get(edge.to) ?? edge.to,
            Etiqueta: edge.label ?? "",
            Estilo: edge.style ?? "curva",
          })),
        },
      ];
      const items: CompatibilityItem[] = sortedNodes.map((node) => ({
        title: node.title || node.kind,
        body: [
          node.body,
          node.checklist?.length
            ? node.checklist.map((item) => `${item.done ? "☑" : "☐"} ${item.text}`).join("\n")
            : "",
          node.linkedPath ? `Vínculo: ${node.linkedPath}` : "",
        ]
          .filter(Boolean)
          .join("\n\n"),
        notes: `Nodo ${node.kind} · Tablero ${board.title}`,
      }));
      if (board.edges.length) {
        items.unshift({
          title: "Mapa de conexiones",
          body: board.edges
            .map(
              (edge) =>
                `${nodeTitles.get(edge.from) ?? edge.from} → ${nodeTitles.get(edge.to) ?? edge.to}${edge.label ? ` · ${edge.label}` : ""}`,
            )
            .join("\n"),
          notes: `Conexiones del tablero ${board.title}`,
        });
      }
      const needsVisuals = !preferredExt || !["csv", "md", "json"].includes(preferredExt);
      const written = await exportCompatibilityCopy(
        {
          title: board.title || session.title,
          sourceModule: "board",
          markdown,
          tables,
          items,
          original: board,
          svg: needsVisuals ? buildBoardSvg(board, effectiveBox).svg : undefined,
          png: needsVisuals
            ? await renderBoardPngDataUrl(board, effectiveBox).catch(() => undefined)
            : undefined,
        },
        preferredExt,
      );
      if (written.length) {
        useSuiteStore.setState({ statusMessage: `Copia compatible exportada: ${written.join(", ")}` });
      }
    } catch (err) {
      useSuiteStore.setState({ lastError: formatIpcError(err) });
    }
  };

  const handleExportSvg = () => {
    if (!board) return;
    const { svg } = buildBoardSvg(board, effectiveBox);
    triggerDownloadText(`${board.title || "tablero"}.svg`, svg, "image/svg+xml;charset=utf-8");
  };

  const handleExportMd = async () => {
    const res = (await execBoard("board.exportMarkdown")) as { markdown?: string } | null;
    if (res?.markdown && board) {
      triggerDownloadText(`${board.title || "tablero"}.md`, res.markdown, "text/markdown;charset=utf-8");
    }
  };

  // MobileAppBar Aa tool sheet & top-bar actions for Tablero (BRD)
  useEffect(() => {
    const onAction = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{
          sessionId: string;
          action: string;
          tool?: BoardTool;
          kind?: BoardNodeKind;
          shapeKind?: string;
        }>
      ).detail;
      if (!detail || detail.sessionId !== session.id) return;
      switch (detail.action) {
        case "setTool":
          if (detail.tool) {
            setTool(detail.tool);
            setConnectFrom(null);
            if (isMobileViewport && (detail.tool === "pen" || detail.tool === "highlighter" || detail.tool === "connect" || detail.tool === "pan")) {
              setMobileBoardMode("canvas");
            }
          }
          break;
        case "addNode":
          if (detail.kind) {
            void addNode(detail.kind, detail.shapeKind ? { shapeKind: detail.shapeKind } : undefined);
          }
          break;
        case "undo":
          void execBoard("board.undo");
          break;
        case "redo":
          void execBoard("board.redo");
          break;
        case "duplicate":
          selectedIds.forEach((id) => void execBoard("board.duplicateNode", { id }));
          break;
        case "delete":
          if (selectedEdgeId) {
            void execBoard("board.disconnect", { id: selectedEdgeId });
            setSelectedEdgeId(null);
          } else if (selectedIds.length > 0) {
            selectedIds.forEach((id) => void execBoard("board.deleteNode", { id }));
            setSelectedIds([]);
          }
          break;
        case "search":
          setSearchOpen((v) => !v);
          break;
        case "zoomToFit":
          zoomToFit();
          break;
        case "zoomIn":
          void execBoard("board.setViewport", { zoom: Math.min(2.4, vp.zoom + 0.15) });
          break;
        case "zoomOut":
          void execBoard("board.setViewport", { zoom: Math.max(0.25, vp.zoom - 0.15) });
          break;
        case "toggleSnap":
          setSnapGrid((g) => !g);
          break;
        case "clearStrokes":
          void execBoard("board.clearStrokes");
          break;
        case "exportPng":
          if (board) void exportBoardAsPng(board, effectiveBox);
          break;
        case "importDoc":
          void handleImportWorkspaceClick();
          break;
      }
    };
    window.addEventListener("tyhco:board-action", onAction);
    return () => window.removeEventListener("tyhco:board-action", onAction);
  });

  return (
    <div className="ccr-editor-shell">
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={handleImageFileSelected}
      />
      <input
        ref={workspaceFileInputRef}
        type="file"
        accept={WORKSPACE_OPEN_ACCEPT}
        style={{ display: "none" }}
        onChange={handleWorkspaceFileSelected}
      />

      {/* Office-Style Ribbon for Tablero de Misión */}
      <div className="ccr-board-ribbon">
        <div className="ccr-board-ribbon-tabs" role="tablist">
          <span className="ccr-icon-plate" style={{ marginRight: "8px", transform: "scale(0.84)" }}>
            <SuiteIcon icon="tyhco:tablero" size={20} />
          </span>
          {(
            [
              ["inicio", "Inicio"],
              ["insertar", "Insertar"],
              ["conectar", "Conectar y Dibujo"],
              ["organizar", "Organizar"],
              ["exportar", "Suite y Exportar"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="ccr-board-ribbon-tab"
              data-active={ribbonTab === id}
              onClick={() => setRibbonTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="ccr-board-ribbon-strip">
          {ribbonTab === "inicio" ? (
            <>
              <div className="ccr-deck-group">
                <button
                  type="button"
                  className={`ccr-keycap ${tool === "select" ? "ccr-keycap--accent" : ""}`}
                  onClick={() => setTool("select")}
                  title="Seleccionar / Marquee (V)"
                >
                  Seleccionar
                </button>
                <button
                  type="button"
                  className={`ccr-keycap ${tool === "pan" ? "ccr-keycap--accent" : ""}`}
                  onClick={() => setTool("pan")}
                  title="Desplazar lienzo (H)"
                >
                  Mano
                </button>
                <button
                  type="button"
                  className="ccr-keycap"
                  onClick={() => void execBoard("board.undo")}
                  title="Deshacer (Ctrl+Z)"
                >
                  Deshacer
                </button>
                <button
                  type="button"
                  className="ccr-keycap"
                  onClick={() => void execBoard("board.redo")}
                  title="Rehacer (Ctrl+Y)"
                >
                  Rehacer
                </button>
                <button
                  type="button"
                  className="ccr-keycap"
                  disabled={selectedIds.length === 0}
                  onClick={() => selectedIds.forEach((id) => void execBoard("board.duplicateNode", { id }))}
                  title="Duplicar selección (Ctrl+D)"
                >
                  Duplicar
                </button>
                <button
                  type="button"
                  className="ccr-keycap"
                  disabled={selectedIds.length === 0 && !selectedEdgeId}
                  onClick={() => {
                    if (selectedEdgeId) {
                      void execBoard("board.disconnect", { id: selectedEdgeId });
                      setSelectedEdgeId(null);
                    } else {
                      selectedIds.forEach((id) => void execBoard("board.deleteNode", { id }));
                      setSelectedIds([]);
                    }
                  }}
                >
                  Eliminar
                </button>
              </div>
              <div className="ccr-deck-group">
                {STICKY_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className="ccr-swatch"
                    style={{ background: hex }}
                    title={`Fondo ${hex}`}
                    disabled={selectedIds.length === 0}
                    onClick={() =>
                      selectedIds.forEach((id) => void execBoard("board.updateNode", { id, bgColor: hex }))
                    }
                  />
                ))}
                <button
                  type="button"
                  className="ccr-keycap"
                  onClick={() => setSearchOpen((v) => !v)}
                  title="Buscar tarjetas (Ctrl+F)"
                >
                  Buscar
                </button>
              </div>
            </>
          ) : null}

          {ribbonTab === "insertar" ? (
            <div className="ccr-deck-group">
              <button type="button" className="ccr-keycap" onClick={() => void addNode("note")}>
                + Nota adhesiva
              </button>
              <button type="button" className="ccr-keycap" onClick={() => void addNode("checklist")}>
                + Checklist
              </button>
              <button type="button" className="ccr-keycap" onClick={() => void addNode("task")}>
                + Tarea
              </button>
              <button type="button" className="ccr-keycap" onClick={() => void addNode("group")}>
                + Marco / Sección
              </button>
              <button type="button" className="ccr-keycap" onClick={() => void addNode("text")}>
                + Texto libre
              </button>
              <button type="button" className="ccr-keycap" onClick={() => void addNode("metric")}>
                + KPI
              </button>
              <button
                type="button"
                className="ccr-keycap"
                onClick={() => void addNode("shape", { shapeKind: "rounded" })}
              >
                + Caja
              </button>
              <button
                type="button"
                className="ccr-keycap"
                onClick={() => void addNode("shape", { shapeKind: "pill" })}
              >
                + Píldora
              </button>
              <button
                type="button"
                className="ccr-keycap"
                onClick={() => void addNode("shape", { shapeKind: "ellipse" })}
              >
                + Óvalo
              </button>
              <button
                type="button"
                className="ccr-keycap"
                onClick={() => imageInputRef.current?.click()}
              >
                + Imagen…
              </button>
              <button type="button" className="ccr-keycap ccr-keycap--accent" onClick={() => void addNode("fileLink")}>
                + Portal Archivo…
              </button>
              <button
                type="button"
                className="ccr-keycap ccr-keycap--accent"
                onClick={() => void handleImportWorkspaceClick()}
              >
                <SuiteIcon icon="ph:file-arrow-down" size={14} />
                <span>Importar documento…</span>
              </button>
            </div>
          ) : null}

          {ribbonTab === "conectar" ? (
            <div className="ccr-deck-group">
              <button
                type="button"
                className={`ccr-keycap ${tool === "connect" ? "ccr-keycap--accent" : ""}`}
                onClick={() => {
                  setTool(tool === "connect" ? "select" : "connect");
                  setConnectFrom(null);
                }}
              >
                {tool === "connect"
                  ? connectFrom
                    ? "Elige destino…"
                    : "Elige origen…"
                  : "Conectar (C)"}
              </button>
              <select
                className="ccr-mini-input"
                style={{ width: "120px" }}
                value={edgeStyle}
                onChange={(e) => setEdgeStyle(e.target.value as "curve" | "straight" | "ortho")}
              >
                <option value="curve">Curva Bézier</option>
                <option value="ortho">Ortogonal</option>
                <option value="straight">Recta</option>
              </select>
              <button
                type="button"
                className={`ccr-keycap ${edgeDashed ? "ccr-keycap--accent" : ""}`}
                onClick={() => setEdgeDashed((d) => !d)}
              >
                {edgeDashed ? "Punteada" : "Sólida"}
              </button>
              <button
                type="button"
                className={`ccr-keycap ${tool === "pen" ? "ccr-keycap--accent" : ""}`}
                onClick={() => setTool(tool === "pen" ? "select" : "pen")}
              >
                Lápiz (P)
              </button>
              <button
                type="button"
                className={`ccr-keycap ${tool === "highlighter" ? "ccr-keycap--accent" : ""}`}
                onClick={() => setTool(tool === "highlighter" ? "select" : "highlighter")}
              >
                Resaltador
              </button>
              {ACCENT_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  className="ccr-swatch"
                  style={{ background: hex, outline: penColor === hex ? "2px solid #14171F" : undefined }}
                  onClick={() => setPenColor(hex)}
                />
              ))}
              <button type="button" className="ccr-keycap" onClick={() => void execBoard("board.clearStrokes")}>
                Limpiar tinta
              </button>
            </div>
          ) : null}

          {ribbonTab === "organizar" ? (
            <div className="ccr-deck-group">
              <button
                type="button"
                className="ccr-keycap"
                disabled={selectedIds.length < 2}
                onClick={() => void execBoard("board.alignNodes", { ids: selectedIds, align: "left" })}
              >
                Alin. Izq
              </button>
              <button
                type="button"
                className="ccr-keycap"
                disabled={selectedIds.length < 2}
                onClick={() => void execBoard("board.alignNodes", { ids: selectedIds, align: "centerX" })}
              >
                Centrar H
              </button>
              <button
                type="button"
                className="ccr-keycap"
                disabled={selectedIds.length < 2}
                onClick={() => void execBoard("board.alignNodes", { ids: selectedIds, align: "top" })}
              >
                Alin. Arriba
              </button>
              <button
                type="button"
                className="ccr-keycap"
                disabled={selectedIds.length < 3}
                onClick={() => void execBoard("board.alignNodes", { ids: selectedIds, align: "distributeH" })}
              >
                Distribuir H
              </button>
              <button
                type="button"
                className="ccr-keycap"
                disabled={!primarySelected}
                onClick={() =>
                  primarySelected && void execBoard("board.setZOrder", { id: primarySelected.id, action: "front" })
                }
              >
                Al frente
              </button>
              <button
                type="button"
                className="ccr-keycap"
                disabled={!primarySelected}
                onClick={() =>
                  primarySelected && void execBoard("board.setZOrder", { id: primarySelected.id, action: "back" })
                }
              >
                Al fondo
              </button>
              <button
                type="button"
                className={`ccr-keycap ${primarySelected?.locked ? "ccr-keycap--accent" : ""}`}
                disabled={!primarySelected}
                onClick={() =>
                  primarySelected &&
                  void execBoard("board.updateNode", { id: primarySelected.id, locked: !primarySelected.locked })
                }
              >
                {primarySelected?.locked ? "Desbloquear" : "Bloquear"}
              </button>
              <button
                type="button"
                className={`ccr-keycap ${snapGrid ? "ccr-keycap--accent" : ""}`}
                onClick={() => setSnapGrid((g) => !g)}
              >
                Imán 20px: {snapGrid ? "ON" : "OFF"}
              </button>
              <button type="button" className="ccr-keycap" onClick={zoomToFit}>
                Encuadrar
              </button>
            </div>
          ) : null}

          {ribbonTab === "exportar" ? (
            <div className="ccr-deck-group">
              <button
                type="button"
                className="ccr-keycap"
                onClick={() => void openFileDialog()}
              >
                <SuiteIcon icon="ph:folder-open" size={14} />
                <span>Abrir documento/proyecto…</span>
              </button>
              <button
                type="button"
                className="ccr-keycap ccr-keycap--accent"
                onClick={() => void saveActiveSession(false)}
              >
                <SuiteIcon icon="ph:floppy-disk" size={14} />
                <span>Guardar</span>
              </button>
              <SaveAsMenu
                nativeLabel="Tablero de Misión (.ccrboard.json)"
                onNative={() => void saveActiveSession(true)}
                onFormat={(ext) => void handleExportCompatible(ext)}
                includeSvg
              />
              <button
                type="button"
                className="ccr-keycap ccr-keycap--accent"
                onClick={() => void sendBoardToYiguirro()}
              >
                Enviar informe a Yigüirro
              </button>
              <button
                type="button"
                className="ccr-keycap"
                onClick={() => void addNode("fileLink", { linkedModuleOverride: "yiguirro" })}
              >
                + Portal Yigüirro
              </button>
              <button
                type="button"
                className="ccr-keycap"
                onClick={() => void addNode("fileLink", { linkedModuleOverride: "hormiga" })}
              >
                + Portal Hormiga
              </button>
              <button
                type="button"
                className="ccr-keycap"
                onClick={() => void addNode("fileLink", { linkedModuleOverride: "tucan" })}
              >
                + Portal Tucán
              </button>
              <button
                type="button"
                className="ccr-keycap"
                onClick={() => void addNode("fileLink", { linkedModuleOverride: "colibri" })}
              >
                + Portal Colibrí
              </button>
              <button type="button" className="ccr-keycap" onClick={() => board && void exportBoardAsPng(board, effectiveBox)}>
                Exportar PNG
              </button>
              <button type="button" className="ccr-keycap" onClick={handleExportSvg}>
                Exportar SVG
              </button>
              <button type="button" className="ccr-keycap" onClick={() => void handleExportMd()}>
                Exportar Markdown
              </button>
            </div>
          ) : null}

          <div className="ccr-deck-group">
            <button
              type="button"
              className="ccr-keycap"
              onClick={() => void execBoard("board.setViewport", { zoom: Math.max(0.25, vp.zoom - 0.15) })}
              title="Alejar zoom"
              aria-label="Alejar zoom"
            >
              <SuiteIcon icon="ph:minus" size={13} />
            </button>
            <span className="ccr-badge">{Math.round(vp.zoom * 100)}%</span>
            <button
              type="button"
              className="ccr-keycap"
              onClick={() => void execBoard("board.setViewport", { zoom: Math.min(2.4, vp.zoom + 0.15) })}
              title="Acercar zoom"
              aria-label="Acercar zoom"
            >
              <SuiteIcon icon="ph:plus" size={13} />
            </button>
          </div>
        </div>
      </div>

      {recoverableDraft && draftNoticeEnabled ? (
        <div className="ccr-yig-recovery-banner" role="status">
          <div className="ccr-yig-recovery-text">
            <SuiteIcon icon="ph:clock-counter-clockwise" size={15} />
            <span>
              Borrador autoguardado disponible (Tablero):{" "}
              <strong>{recoverableDraft.title}</strong> (
              {new Date(recoverableDraft.updatedAt).toLocaleString([], {
                hour: "2-digit",
                minute: "2-digit",
                day: "2-digit",
                month: "2-digit",
              })}
              )
            </span>
          </div>
          <div className="ccr-yig-bar-group">
            <button
              type="button"
              className="ccr-keycap ccr-keycap--accent"
              onClick={() => void handleRestoreBoardDraft()}
            >
              Restaurar borrador
            </button>
            <button type="button" className="ccr-keycap" onClick={handleDiscardBoardDraft}>
              Descartar
            </button>
            <button
              type="button"
              className="ccr-keycap"
              title="No volver a mostrar avisos de borrador (el autoguardado sigue activo). Se reactiva desde Ctrl+K."
              onClick={() => setDraftNoticeEnabled(false)}
            >
              <SuiteIcon icon="ph:bell-slash" size={13} />
              <span>No avisar</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* Mobile-only compact mode bar (<= 640px): Tarjetas (100% width) vs Lienzo (auto-fit) */}
      {isMobileViewport ? (
        <div className="ccr-board-mob-bar" role="toolbar" aria-label="Vista móvil del tablero">
          <div className="ccr-board-mob-seg" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mobileBoardMode === "cards"}
              data-active={mobileBoardMode === "cards" || undefined}
              onClick={() => setMobileBoardMode("cards")}
            >
              Tarjetas ({sortedNodes.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileBoardMode === "canvas"}
              data-active={mobileBoardMode === "canvas" || undefined}
              onClick={() => setMobileBoardMode("canvas")}
            >
              Lienzo
            </button>
          </div>
          {mobileBoardMode === "cards" ? (
            <button
              type="button"
              className="ccr-board-mob-btn ccr-board-mob-btn--accent"
              onClick={() => void addNode("note")}
            >
              + Nota
            </button>
          ) : (
            <div className="ccr-board-mob-zoom">
              <button
                type="button"
                className="ccr-board-mob-btn"
                onClick={zoomToFit}
              >
                Encuadrar
              </button>
              <button
                type="button"
                className="ccr-board-mob-btn"
                aria-label="Alejar zoom"
                onClick={() => void execBoard("board.setViewport", { zoom: Math.max(0.15, vp.zoom - 0.12) })}
              >
                −
              </button>
              <span className="ccr-board-mob-pct">{Math.round(vp.zoom * 100)}%</span>
              <button
                type="button"
                className="ccr-board-mob-btn"
                aria-label="Acercar zoom"
                onClick={() => void execBoard("board.setViewport", { zoom: Math.min(2.4, vp.zoom + 0.12) })}
              >
                +
              </button>
            </div>
          )}
        </div>
      ) : null}

      {/* Mobile 100%-Width Responsive Card Feed (<= 640px) */}
      {isMobileViewport && mobileBoardMode === "cards" ? (
        <div className="ccr-board-mob-feed" aria-label="Contenido completo del tablero">
          {searchOpen ? (
            <div className="ccr-board-mob-search">
              <input
                className="ccr-mini-input"
                style={{ flex: 1, minWidth: 0 }}
                placeholder="Filtrar tarjetas del tablero…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <button type="button" className="ccr-keycap" onClick={() => { setSearchQuery(""); setSearchOpen(false); }}>
                ×
              </button>
            </div>
          ) : null}

          {(searchQuery.trim() ? searchMatches : [...sortedNodes].sort((a, b) => a.y - b.y || a.x - b.x)).map((node) => {
            const linkedMeta = node.linkedModule ? MODULES_META[node.linkedModule] : null;
            const isSelected = selectedIds.includes(node.id);
            const checkDoneCount = (node.checklist ?? []).filter((c) => c.done).length;
            const checkTotal = (node.checklist ?? []).length;
            const outgoingEdges = (board?.edges ?? []).filter((e) => e.from === node.id);

            return (
              <article
                key={node.id}
                className="ccr-board-mob-card"
                data-kind={node.kind}
                data-selected={isSelected || undefined}
                style={
                  {
                    background: node.bgColor ?? undefined,
                    color: node.bgColor ? "#14171f" : undefined,
                    "--node-accent": node.accent || "#FF5A36",
                  } as CSSProperties
                }
                onClick={() => setSelectedIds([node.id])}
              >
                <div className="ccr-board-mob-card-head">
                  {node.kind === "task" ? (
                    <input
                      type="checkbox"
                      checked={Boolean(node.checked)}
                      onChange={(e) =>
                        void execBoard("board.updateNode", { id: node.id, checked: e.target.checked })
                      }
                    />
                  ) : null}
                  {linkedMeta ? <SuiteIcon icon={linkedMeta.iconName} size={18} /> : null}
                  <input
                    className="ccr-board-input"
                    defaultValue={node.title}
                    onBlur={(e) => {
                      if (e.target.value !== node.title) {
                        void execBoard("board.updateNode", { id: node.id, title: e.target.value });
                      }
                    }}
                  />
                  <span className="ccr-board-mob-kind">{node.kind}</span>
                  <button
                    type="button"
                    className="ccr-channel-close"
                    title="Eliminar"
                    aria-label="Eliminar tarjeta"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      void execBoard("board.deleteNode", { id: node.id });
                    }}
                  >
                    ×
                  </button>
                </div>

                {node.kind === "image" && node.imageDataUrl ? (
                  <img
                    src={node.imageDataUrl}
                    alt={node.title}
                    style={{ width: "100%", maxHeight: "220px", objectFit: "contain", borderRadius: "6px" }}
                  />
                ) : null}

                {node.kind === "checklist" ? (
                  <div className="ccr-board-checklist">
                    {checkTotal > 0 ? (
                      <div className="ccr-board-progress">
                        <div style={{ width: `${Math.round((checkDoneCount / checkTotal) * 100)}%` }} />
                      </div>
                    ) : null}
                    {(node.checklist ?? []).map((item) => (
                      <label key={item.id} className="ccr-board-check-row">
                        <input
                          type="checkbox"
                          checked={item.done}
                          onChange={(e) => {
                            const updated = (node.checklist ?? []).map((it) =>
                              it.id === item.id ? { ...it, done: e.target.checked } : it,
                            );
                            void execBoard("board.updateNode", { id: node.id, checklist: updated });
                          }}
                        />
                        <span style={{ textDecoration: item.done ? "line-through" : "none", flex: 1 }}>
                          {item.text}
                        </span>
                      </label>
                    ))}
                    <div style={{ display: "flex", gap: "4px", marginTop: "4px" }}>
                      <input
                        className="ccr-mini-input"
                        style={{ flex: 1 }}
                        placeholder="+ Añadir ítem…"
                        value={newCheckInputs[node.id] ?? ""}
                        onChange={(e) =>
                          setNewCheckInputs((prev) => ({ ...prev, [node.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            const txt = (newCheckInputs[node.id] ?? "").trim();
                            if (!txt) return;
                            const nextList = [
                              ...(node.checklist ?? []),
                              { id: `chk-${Date.now()}`, text: txt, done: false },
                            ];
                            setNewCheckInputs((prev) => ({ ...prev, [node.id]: "" }));
                            void execBoard("board.updateNode", { id: node.id, checklist: nextList });
                          }
                        }}
                      />
                    </div>
                  </div>
                ) : (
                  <textarea
                    className="ccr-board-body ccr-board-mob-textarea"
                    rows={3}
                    defaultValue={node.body}
                    onBlur={(e) => {
                      if (e.target.value !== node.body) {
                        void execBoard("board.updateNode", { id: node.id, body: e.target.value });
                      }
                    }}
                  />
                )}

                {node.linkedPath || node.linkedModule ? (
                  <button
                    type="button"
                    className="ccr-keycap"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      if (node.linkedPath && isTauriRuntime()) {
                        void openFilePath(node.linkedPath);
                      } else if (node.linkedModule) {
                        void activateModuleChannel(node.linkedModule);
                      }
                    }}
                  >
                    Abrir en {linkedMeta?.name ?? "Estación"}
                  </button>
                ) : null}

                {outgoingEdges.length > 0 ? (
                  <div className="ccr-board-mob-edges">
                    {outgoingEdges.map((edge) => {
                      const target = board?.nodes.find((n) => n.id === edge.to);
                      if (!target) return null;
                      return (
                        <span key={edge.id} className="ccr-board-mob-edge-chip">
                          → {target.title}{edge.label ? ` (${edge.label})` : ""}
                        </span>
                      );
                    })}
                  </div>
                ) : null}
              </article>
            );
          })}

          {sortedNodes.length === 0 ? (
            <div className="ccr-board-mob-empty">
              <p>Este tablero aún no tiene tarjetas.</p>
              <button
                type="button"
                className="ccr-board-mob-btn ccr-board-mob-btn--accent"
                onClick={() => void addNode("note")}
              >
                + Crear primera nota
              </button>
            </div>
          ) : null}
        </div>
      ) : (
      /* Spatial Canvas */
      <div
        ref={canvasRef}
        className="ccr-board-canvas"
        style={{ cursor: tool === "pan" ? "grab" : tool === "pen" || tool === "highlighter" ? "crosshair" : "default" }}
        onPointerDown={handleCanvasPointerDown}
        onWheel={handleWheel}
      >
        <div
          className="ccr-board-world"
          style={{
            transform: `translate(${effectivePanX}px, ${effectivePanY}px) scale(${vp.zoom})`,
          }}
        >
          {/* SVG Connections & Freehand Strokes Layer */}
          <svg
            width="6000"
            height="6000"
            style={{ position: "absolute", top: -1500, left: -1500, pointerEvents: "none", overflow: "visible" }}
          >
            <defs>
              <marker id="ccr-board-arrow" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto">
                <path d="M0,0 L0,6 L9,3 z" fill="#FF5A36" />
              </marker>
            </defs>
            <g transform="translate(1500, 1500)">
              {(board?.edges ?? []).map((edge) => {
                const fromNode = board?.nodes.find((n) => n.id === edge.from);
                const toNode = board?.nodes.find((n) => n.id === edge.to);
                if (!fromNode || !toNode) return null;
                const p = edgePathSvg(effectiveBox(fromNode), effectiveBox(toNode), edge.style);
                const strokeColor = edge.color || "#FF5A36";
                const isSelected = selectedEdgeId === edge.id;

                return (
                  <g
                    key={edge.id}
                    style={{ pointerEvents: "auto", cursor: "pointer" }}
                    onPointerDown={(ev) => {
                      ev.stopPropagation();
                      setSelectedEdgeId(edge.id);
                      setSelectedIds([]);
                    }}
                  >
                    <path d={p.d} fill="none" stroke="transparent" strokeWidth={12} />
                    <path
                      d={p.d}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={isSelected ? 3.8 : 2.3}
                      strokeDasharray={edge.dashed ? "6 4" : undefined}
                      markerEnd={edge.arrow !== false ? "url(#ccr-board-arrow)" : undefined}
                    />
                    {edge.label ? (
                      <text
                        x={p.midX}
                        y={p.midY - 8}
                        fill="currentColor"
                        fontSize="11"
                        fontFamily="JetBrains Mono"
                        textAnchor="middle"
                      >
                        {edge.label}
                      </text>
                    ) : null}
                  </g>
                );
              })}

              {(board?.strokes ?? []).map((st) => (
                <path
                  key={st.id}
                  d={strokePathSvg(st.points)}
                  fill="none"
                  stroke={st.color}
                  strokeWidth={st.width}
                  strokeOpacity={st.opacity ?? 1}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}

              {activeStrokePts.length >= 2 ? (
                <path
                  d={strokePathSvg(activeStrokePts)}
                  fill="none"
                  stroke={penColor}
                  strokeWidth={tool === "highlighter" ? 14 : 3.2}
                  strokeOpacity={tool === "highlighter" ? 0.34 : 1}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : null}
            </g>
          </svg>

          {/* Cards & Elements */}
          {sortedNodes.map((node) => {
            const box = effectiveBox(node);
            const linkedMeta = node.linkedModule ? MODULES_META[node.linkedModule] : null;
            const isSelected = selectedIds.includes(node.id) || connectFrom === node.id;
            const checkDoneCount = (node.checklist ?? []).filter((c) => c.done).length;
            const checkTotal = (node.checklist ?? []).length;

            return (
              <div
                key={node.id}
                className="ccr-board-node"
                data-kind={node.kind}
                data-shape={node.shapeKind ?? undefined}
                data-selected={isSelected}
                style={
                  {
                    left: `${box.x}px`,
                    top: `${box.y}px`,
                    width: `${box.w}px`,
                    minHeight: `${box.h}px`,
                    zIndex: node.zIndex ?? 1,
                    background: node.bgColor ?? undefined,
                    color: node.bgColor ? "#14171f" : undefined,
                    "--node-accent": node.accent,
                  } as CSSProperties
                }
                onPointerDown={(ev) => startCardDrag(node, ev)}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  {node.kind === "task" ? (
                    <input
                      type="checkbox"
                      checked={Boolean(node.checked)}
                      onChange={(e) =>
                        void execBoard("board.updateNode", { id: node.id, checked: e.target.checked })
                      }
                    />
                  ) : null}
                  {linkedMeta ? (
                    <SuiteIcon icon={linkedMeta.iconName} size={18} />
                  ) : null}
                  <input
                    className="ccr-board-input"
                    defaultValue={node.title}
                    onBlur={(e) => {
                      if (e.target.value !== node.title) {
                        void execBoard("board.updateNode", { id: node.id, title: e.target.value });
                      }
                    }}
                  />
                  {node.locked ? <span className="ccr-kbd">LCK</span> : null}
                  <button
                    type="button"
                    className="ccr-channel-close"
                    title="Eliminar"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      void execBoard("board.deleteNode", { id: node.id });
                    }}
                  >
                    ×
                  </button>
                </div>

                {node.kind === "image" && node.imageDataUrl ? (
                  <img
                    src={node.imageDataUrl}
                    alt={node.title}
                    style={{ width: "100%", maxHeight: `${box.h - 44}px`, objectFit: "contain" }}
                  />
                ) : null}

                {node.kind === "checklist" ? (
                  <div className="ccr-board-checklist">
                    {checkTotal > 0 ? (
                      <div className="ccr-board-progress">
                        <div style={{ width: `${Math.round((checkDoneCount / checkTotal) * 100)}%` }} />
                      </div>
                    ) : null}
                    {(node.checklist ?? []).map((item) => (
                      <label key={item.id} className="ccr-board-check-row">
                        <input
                          type="checkbox"
                          checked={item.done}
                          onChange={(e) => {
                            const updated = (node.checklist ?? []).map((it) =>
                              it.id === item.id ? { ...it, done: e.target.checked } : it,
                            );
                            void execBoard("board.updateNode", { id: node.id, checklist: updated });
                          }}
                        />
                        <span style={{ textDecoration: item.done ? "line-through" : "none", flex: 1 }}>
                          {item.text}
                        </span>
                      </label>
                    ))}
                    <div style={{ display: "flex", gap: "4px", marginTop: "2px" }}>
                      <input
                        className="ccr-mini-input"
                        placeholder="+ Añadir ítem…"
                        value={newCheckInputs[node.id] ?? ""}
                        onChange={(e) =>
                          setNewCheckInputs((prev) => ({ ...prev, [node.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            const txt = (newCheckInputs[node.id] ?? "").trim();
                            if (!txt) return;
                            const nextList = [
                              ...(node.checklist ?? []),
                              { id: `chk-${Date.now()}`, text: txt, done: false },
                            ];
                            setNewCheckInputs((prev) => ({ ...prev, [node.id]: "" }));
                            void execBoard("board.updateNode", { id: node.id, checklist: nextList });
                          }
                        }}
                      />
                    </div>
                  </div>
                ) : (
                  <textarea
                    className="ccr-board-body"
                    defaultValue={node.body}
                    onBlur={(e) => {
                      if (e.target.value !== node.body) {
                        void execBoard("board.updateNode", { id: node.id, body: e.target.value });
                      }
                    }}
                  />
                )}

                {node.linkedPath || node.linkedModule ? (
                  <button
                    type="button"
                    className="ccr-keycap"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      if (node.linkedPath && isTauriRuntime()) {
                        void openFilePath(node.linkedPath);
                      } else if (node.linkedModule) {
                        void activateModuleChannel(node.linkedModule);
                      }
                    }}
                  >
                    Abrir en {linkedMeta?.name ?? "Estación"}
                  </button>
                ) : null}

                {isSelected && selectedIds.length === 1 && !node.locked
                  ? (["nw", "n", "ne", "e", "se", "s", "sw", "w"] as ResizeDir[]).map((dir) => {
                      const pos: CSSProperties = {
                        top: dir.includes("n") ? -5 : dir.includes("s") ? undefined : "calc(50% - 4px)",
                        bottom: dir.includes("s") ? -5 : undefined,
                        left: dir.includes("w") ? -5 : dir.includes("e") ? undefined : "calc(50% - 4px)",
                        right: dir.includes("e") ? -5 : undefined,
                        cursor:
                          dir === "nw" || dir === "se"
                            ? "nwse-resize"
                            : dir === "ne" || dir === "sw"
                              ? "nesw-resize"
                              : dir === "n" || dir === "s"
                                ? "ns-resize"
                                : "ew-resize",
                      };
                      return (
                        <div
                          key={dir}
                          data-resize="true"
                          className="ccr-board-resize-handle"
                          style={pos}
                          onPointerDown={(ev) => startResize(node, dir, ev)}
                        />
                      );
                    })
                  : null}
              </div>
            );
          })}
        </div>

        {/* Marquee Box */}
        {marquee ? (
          <div
            className="ccr-board-marquee"
            style={{
              left: Math.min(marquee.x0, marquee.x1),
              top: Math.min(marquee.y0, marquee.y1),
              width: Math.abs(marquee.x1 - marquee.x0),
              height: Math.abs(marquee.y1 - marquee.y0),
            }}
          />
        ) : null}

        {/* Search Overlay (Ctrl+F) */}
        {searchOpen ? (
          <div className="ccr-board-search-bar" onPointerDown={(e) => e.stopPropagation()}>
            <input
              autoFocus
              className="ccr-mini-input"
              style={{ width: "190px" }}
              placeholder="Buscar tarjeta…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchMatches[0] ? (
              <button
                type="button"
                className="ccr-keycap"
                onClick={() => jumpToNode(searchMatches[0])}
              >
                Ir ({searchMatches.length})
              </button>
            ) : null}
            <button type="button" className="ccr-keycap" onClick={() => setSearchOpen(false)}>
              ×
            </button>
          </div>
        ) : null}

        {/* Edge Inspector Floating Bar */}
        {selectedEdge ? (
          <div className="ccr-board-edge-bar" onPointerDown={(e) => e.stopPropagation()}>
            <span className="ccr-kv-key" style={{ width: "auto" }}>
              CONEXIÓN:
            </span>
            <input
              className="ccr-mini-input"
              style={{ width: "130px" }}
              defaultValue={selectedEdge.label ?? ""}
              placeholder="Etiqueta…"
              onBlur={(e) =>
                void execBoard("board.updateEdge", {
                  id: selectedEdge.id,
                  label: e.target.value || null,
                })
              }
            />
            <button
              type="button"
              className="ccr-keycap"
              onClick={() =>
                void execBoard("board.updateEdge", {
                  id: selectedEdge.id,
                  dashed: !selectedEdge.dashed,
                })
              }
            >
              {selectedEdge.dashed ? "Punteada" : "Sólida"}
            </button>
            <button
              type="button"
              className="ccr-keycap"
              onClick={() => {
                const order: Array<"curve" | "ortho" | "straight"> = ["curve", "ortho", "straight"];
                const next = order[(order.indexOf((selectedEdge.style as "curve") ?? "curve") + 1) % 3];
                void execBoard("board.updateEdge", { id: selectedEdge.id, style: next });
              }}
            >
              Trazo: {selectedEdge.style ?? "curve"}
            </button>
            <button
              type="button"
              className="ccr-keycap"
              onClick={() => {
                void execBoard("board.disconnect", { id: selectedEdge.id });
                setSelectedEdgeId(null);
              }}
            >
              Quitar
            </button>
          </div>
        ) : null}

        {/* Interactive Minimap */}
        {board ? (
          <div
            className="ccr-board-minimap"
            title="Minimapa espacial · Clic para centrar vista"
            onPointerDown={(ev) => {
              ev.stopPropagation();
              const rect = ev.currentTarget.getBoundingClientRect();
              const canvasRect = canvasRef.current?.getBoundingClientRect();
              if (!canvasRect) return;
              const wx = ((ev.clientX - rect.left) / rect.width) * 2400 - 200;
              const wy = ((ev.clientY - rect.top) / rect.height) * 1600 - 200;
              void execBoard("board.setViewport", {
                x: canvasRect.width / 2 - wx * vp.zoom,
                y: canvasRect.height / 2 - wy * vp.zoom,
              });
            }}
          >
            <svg width="184" height="122" viewBox="-200 -200 2400 1600">
              {board.nodes.map((n) => (
                <rect
                  key={n.id}
                  x={n.x}
                  y={n.y}
                  width={n.w}
                  height={n.h}
                  fill={n.accent || "#FF5A36"}
                  fillOpacity={0.65}
                  rx={12}
                />
              ))}
            </svg>
          </div>
        ) : null}
      </div>
      )}
    </div>
  );
}
