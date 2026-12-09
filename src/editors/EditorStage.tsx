import type { SessionSummary } from "../lib/types";
import { BoardEditor } from "./board/BoardEditor";
import { ColibriEditor } from "./colibri/ColibriEditor";
import { HormigaEditor } from "./hormiga/HormigaEditor";
import { TucanEditor } from "./tucan/TucanEditor";
import { YiguirroEditor } from "./yiguirro/YiguirroEditor";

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
 * without ever reloading WebAssembly apps.
 */
export function EditorStage({ sessions, activeSessionId, visible }: EditorStageProps) {
  return (
    <div
      className="ccr-stage-deck"
      data-visible={visible}
      aria-hidden={!visible}
    >
      {sessions.map((session) => {
        const isCurrent = visible && session.id === activeSessionId;
        return (
          <div
            key={session.id}
            className="ccr-stage-pane"
            data-active={isCurrent}
            aria-hidden={!isCurrent}
          >
            {renderEditor(session)}
          </div>
        );
      })}
    </div>
  );
}
