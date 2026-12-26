import { lazy, Suspense } from "react";
import type { SessionSummary } from "../lib/types";

const YiguirroEditor = lazy(() =>
  import("./yiguirro/YiguirroEditor").then((m) => ({ default: m.YiguirroEditor })),
);
const HormigaEditor = lazy(() =>
  import("./hormiga/HormigaEditor").then((m) => ({ default: m.HormigaEditor })),
);
const TucanEditor = lazy(() =>
  import("./tucan/TucanEditor").then((m) => ({ default: m.TucanEditor })),
);
const BoardEditor = lazy(() =>
  import("./board/BoardEditor").then((m) => ({ default: m.BoardEditor })),
);
const ColibriEditor = lazy(() =>
  import("./colibri/ColibriEditor").then((m) => ({ default: m.ColibriEditor })),
);

interface EditorStageProps {
  sessions: SessionSummary[];
  activeSessionId: string | null;
  visible: boolean;
}

function renderEditor(session: SessionSummary) {
  switch (session.module) {
    case "yiguirro":
      return <YiguirroEditor session={session} />;
    case "hormiga":
      return <HormigaEditor session={session} />;
    case "tucan":
      return <TucanEditor session={session} />;
    case "board":
      return <BoardEditor session={session} />;
    case "colibri":
      return <ColibriEditor session={session} />;
  }
}

/**
 * Keeps every open session mounted in the DOM and switches visibility via CSS so
 * tabbing between Yigüirro, Hormiga, Tucán, Tablero, and Hub is instantaneous (0 ms)
 * without ever reloading WebAssembly apps. Editors load on demand so heavy deps
 * like ECharts (~1 MB) never block initial page load.
 */
export function EditorStage({ sessions, activeSessionId, visible }: EditorStageProps) {
  // On mobile phones (<=640px), mounting 2-3 simultaneous WASM/WebGL2 iframes
  // consumes 350+ MB RAM and stalls/freezes the browser tab. Only mount the active
  // session on phones; desktop (>640px) keeps all sessions mounted for 0 ms switching.
  const isCompactMobile = typeof window !== "undefined" && window.innerWidth <= 640;
  const renderedSessions = isCompactMobile
    ? sessions.filter((s) => visible && s.id === activeSessionId)
    : sessions;

  return (
    <div
      className="ccr-stage-deck"
      data-visible={visible}
      aria-hidden={!visible}
    >
      {renderedSessions.map((session) => {
        const isCurrent = visible && session.id === activeSessionId;
        return (
          <div
            key={session.id}
            className="ccr-stage-pane"
            data-active={isCurrent}
            aria-hidden={!isCurrent}
          >
            <Suspense
              fallback={
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    height: "100%",
                    fontSize: "13px",
                    opacity: 0.72,
                  }}
                >
                  Cargando módulo…
                </div>
              }
            >
              {renderEditor(session)}
            </Suspense>
          </div>
        );
      })}
    </div>
  );
}
