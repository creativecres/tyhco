import { useCallback, useState } from "react";
import { SuiteIcon } from "../../lib/icons";
import type { SessionSummary } from "../../lib/types";
import { EmbeddedCraftHost } from "../EmbeddedCraftHost";
import { HormigaEChartsDrawer } from "./HormigaEChartsDrawer";

interface HormigaEditorProps {
  session: SessionSummary;
}

export function HormigaEditor({ session }: HormigaEditorProps) {
  const [engineReady, setEngineReady] = useState(false);
  const [echartsOpen, setEchartsOpen] = useState(false);

  const handleEngineReady = useCallback(
    (readySessionId: string) => {
      if (readySessionId === session.id) {
        setEngineReady(true);
      }
    },
    [session.id],
  );

  return (
    <div className="ccr-yig-shell" data-module="hormiga">
      <div className="ccr-yig-studio-bar" role="toolbar" aria-label="Herramientas de Hormiga">
        <div className="ccr-yig-bar-group">
          <span
            className="ccr-yig-pill"
            style={{ cursor: "default" }}
            title={engineReady ? "Motor Hormiga listo · 500+ funciones y gráficos nativos" : "Preparando el motor"}
          >
            <SuiteIcon icon="tyhco:hormiga" size={13} />
            <span>{engineReady ? "Hormiga lista" : "Inicializando…"}</span>
          </span>
        </div>

        <div className="ccr-yig-bar-group">
          <button
            type="button"
            className="ccr-yig-pill"
            data-active={echartsOpen}
            onClick={() => setEchartsOpen((v) => !v)}
            title="Abrir estudio de gráficos interactivos Apache ECharts conectado a tu hoja"
          >
            <SuiteIcon icon="ph:chart-bar" size={13} />
            <span>Gráficos Apache ECharts</span>
          </button>
        </div>
      </div>

      <div className="ccr-yig-workspace">
        <div className="ccr-yig-canvas-host">
          <EmbeddedCraftHost
            session={session}
            appId="gridcraft"
            mountPath="/apps/hormiga/index.html"
            moduleTitle="Hormiga"
            extraQuery="&chrome=notitlebar"
            onReady={handleEngineReady}
          />
        </div>

        {echartsOpen ? (
          <HormigaEChartsDrawer sessionId={session.id} onClose={() => setEchartsOpen(false)} />
        ) : null}
      </div>
    </div>
  );
}
