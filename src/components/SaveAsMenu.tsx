import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SuiteIcon } from "../lib/icons";
import { isTauriRuntime } from "../lib/ipc";

interface SaveAsMenuProps {
  nativeLabel: string;
  onNative: () => void;
  onFormat: (ext: string) => void;
  includeSvg?: boolean;
  buttonClassName?: string;
  buttonLabel?: string;
  compact?: boolean;
}

const OFFICE_FORMATS = [
  { ext: "docx", label: "Documento Word (.docx)", icon: "ph:file-doc" },
  { ext: "xlsx", label: "Libro Excel (.xlsx)", icon: "ph:file-xls" },
  { ext: "pptx", label: "Presentación (.pptx)", icon: "ph:file-ppt" },
  { ext: "pdf", label: "PDF (.pdf)", icon: "ph:file-pdf" },
];

const TEXT_FORMATS = [
  { ext: "csv", label: "Datos CSV (.csv)", icon: "ph:file-csv" },
  { ext: "md", label: "Markdown (.md)", icon: "ph:markdown-logo" },
  { ext: "html", label: "Web interactiva (.html)", icon: "ph:globe" },
  { ext: "json", label: "JSON interoperable (.json)", icon: "ph:file-js" },
  { ext: "png", label: "Imagen PNG (.png)", icon: "ph:image" },
];

const MENU_MIN_WIDTH = 252;

/**
 * "Guardar como…" chooser: native project format + every compatible export
 * format. Binary Office/PDF targets only run inside the desktop app (engine).
 * The menu is portalled to document.body so ribbon overflow/z-index can't
 * clip or bury it.
 */
export function SaveAsMenu({
  nativeLabel,
  onNative,
  onFormat,
  includeSvg = false,
  buttonClassName = "ccr-keycap",
  buttonLabel = "Guardar como…",
  compact = false,
}: SaveAsMenuProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; flip: boolean }>({
    left: 0,
    top: 0,
    flip: false,
  });
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const desktop = isTauriRuntime();

  const measure = useCallback(() => {
    const btn = rootRef.current?.querySelector("button");
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuHeight = menuRef.current?.offsetHeight ?? 340;
    const spaceBelow = window.innerHeight - rect.bottom;
    const flip = spaceBelow < menuHeight + 12 && rect.top > menuHeight + 12;
    const left = Math.max(
      8,
      Math.min(rect.right - MENU_MIN_WIDTH, window.innerWidth - MENU_MIN_WIDTH - 8),
    );
    setPos({ left, top: flip ? rect.top - 4 : rect.bottom + 4, flip });
  }, []);

  useEffect(() => {
    if (!open) return;
    measure();
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        rootRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", measure);
    };
  }, [open, measure]);

  // Re-measure once the menu is mounted so `flip` uses its real height.
  useEffect(() => {
    if (open) {
      requestAnimationFrame(measure);
    }
  }, [open, measure]);

  const pick = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  const menu = open ? (
    <div
      ref={menuRef}
      className="ccr-saveas-menu"
      role="menu"
      aria-label="Formatos de guardado"
      style={{
        position: "fixed",
        left: pos.left,
        top: pos.top,
        transform: pos.flip ? "translateY(-100%)" : undefined,
      }}
    >
      <button
        type="button"
        role="menuitem"
        className="ccr-saveas-item ccr-saveas-item--native"
        onClick={() => pick(onNative)}
      >
        <SuiteIcon icon="ph:floppy-disk" size={14} />
        <span>{nativeLabel}</span>
      </button>
      <div className="ccr-saveas-sep" aria-hidden="true" />
      <div className="ccr-saveas-label">Copia compatible</div>
      {OFFICE_FORMATS.map((f) => (
        <button
          key={f.ext}
          type="button"
          role="menuitem"
          className="ccr-saveas-item"
          disabled={!desktop}
          title={desktop ? undefined : "Requiere la app de escritorio Tyhco"}
          onClick={() => pick(() => onFormat(f.ext))}
        >
          <SuiteIcon icon={f.icon} size={14} />
          <span>{f.label}</span>
          {!desktop ? <span className="ccr-saveas-note">Desktop</span> : null}
        </button>
      ))}
      {TEXT_FORMATS.map((f) => (
        <button
          key={f.ext}
          type="button"
          role="menuitem"
          className="ccr-saveas-item"
          onClick={() => pick(() => onFormat(f.ext))}
        >
          <SuiteIcon icon={f.icon} size={14} />
          <span>{f.label}</span>
        </button>
      ))}
      {includeSvg ? (
        <button
          type="button"
          role="menuitem"
          className="ccr-saveas-item"
          onClick={() => pick(() => onFormat("svg"))}
        >
          <SuiteIcon icon="ph:vector-two" size={14} />
          <span>Imagen vectorial (.svg)</span>
        </button>
      ) : null}
    </div>
  ) : null;

  return (
    <div className="ccr-saveas" ref={rootRef}>
      <button
        type="button"
        className={buttonClassName}
        data-open={open || undefined}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Guardar como…: elige el formato de salida"
      >
        <SuiteIcon icon="ph:floppy-disk-back" size={compact ? 13 : 14} />
        <span>{buttonLabel}</span>
        <SuiteIcon icon="ph:caret-down" size={11} />
      </button>
      {menu ? createPortal(menu, document.body) : null}
    </div>
  );
}
