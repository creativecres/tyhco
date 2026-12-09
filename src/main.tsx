import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./theme/fonts.css";
import "./theme/tokens.css";
import "./theme/console.css";
import "./theme/editors.css";
import "./theme/colibri.css";
import "./theme/landing.css";
import App from "./App";
import { runBrandMigration } from "./lib/brandMigration";

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("Elemento raíz #root no encontrado");
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

void runBrandMigration();

if (
  import.meta.env.PROD &&
  "serviceWorker" in navigator &&
  !("__TAURI_INTERNALS__" in window)
) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch(() => {
      // La suite sigue funcionando online sin SW.
    });
  });
}
