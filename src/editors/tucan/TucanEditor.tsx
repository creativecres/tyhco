import { useEffect, useState } from "react";
import { SuiteIcon } from "../../lib/icons";
import type { SessionSummary } from "../../lib/types";
import { EmbeddedCraftHost } from "../EmbeddedCraftHost";
import { TucanSpatialCanvas } from "./TucanSpatialCanvas";

type TucanViewMode = "classic" | "spatial";

function viewModeKey(session: SessionSummary): string {
  return `tyhco.tucan.view-mode.${session.id}`;
}

function readViewMode(session: SessionSummary): TucanViewMode {
  try {
    return window.localStorage.getItem(viewModeKey(session)) === "spatial" ? "spatial" : "classic";
  } catch {
    return "classic";
  }
}

export function TucanEditor({
  session,
  embeddedQuery,
}: {
  session: SessionSummary;
  embeddedQuery?: string;
}) {
  const [viewMode, setViewMode] = useState<TucanViewMode>(() => readViewMode(session));
  const [engineReady, setEngineReady] = useState(false);

  useEffect(() => {
    setViewMode(readViewMode(session));
    setEngineReady(false);
  }, [session]);

  useEffect(() => {
    try {
      window.localStorage.setItem(viewModeKey(session), viewMode);
    } catch {
      // Mode persistence is best-effort in browser preview.
    }
  }, [session, viewMode]);

  return (
    <div className="ccr-tucan-shell">
      <div className="ccr-tucan-modebar">
        <div className="ccr-tucan-mode-title">
          <SuiteIcon icon="tyhco:tucan" size={16} />
          <strong>TUCÁN</strong>
          <span>{viewMode === "classic" ? "Editor secuencial" : "Mapa de cámara"}</span>
        </div>
        <div className="ccr-segmented" role="tablist" aria-label="Modo de edición de Tucán">
          <button
            type="button"
            role="tab"
            data-active={viewMode === "classic" || undefined}
            aria-selected={viewMode === "classic"}
            onClick={() => setViewMode("classic")}
          >
            <SuiteIcon icon="ph:presentation" size={13} />
            Diapositivas
          </button>
          <button
            type="button"
            role="tab"
            data-active={viewMode === "spatial" || undefined}
            aria-selected={viewMode === "spatial"}
            onClick={() => setViewMode("spatial")}
          >
            <SuiteIcon icon="ph:corners-out" size={13} />
            Lienzo espacial
          </button>
        </div>
        <span
          className="ccr-tucan-mode-meta"
          title={engineReady ? "Motor WASM sincronizado" : "Preparando motor WASM"}
        >
          {engineReady ? "WASM listo" : "WASM…"}
        </span>
      </div>

      <div className="ccr-tucan-stage">
        <div className="ccr-tucan-classic-pane" data-active={viewMode === "classic" || undefined}>
          <EmbeddedCraftHost
            appId="deckcraft"
            mountPath="/apps/tucan/index.html"
            moduleTitle="Tucán"
            session={session}
            extraQuery={embeddedQuery}
            onReady={() => setEngineReady(true)}
          />
        </div>
        <div className="ccr-tucan-spatial-pane" data-active={viewMode === "spatial" || undefined}>
          <TucanSpatialCanvas session={session} active={viewMode === "spatial"} engineReady={engineReady} />
        </div>
      </div>
    </div>
  );
}
