import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./fjordranger/App.tsx";
import FjordPage from "./pages/FjordPage.tsx";
import { initAppState, migrateLocalStorage } from "./fjordranger/appState.ts";
import "@fontsource/pt-serif/400.css";
import "./index.css";

// One bundle, two roles: in the main window it draws the browser's tab bar + toolbar and the
// full-window screens; at a fjord:// address it is that page (home, search, history, …).
async function start() {
  const root = createRoot(document.getElementById("app")!);
  if (window.location.protocol === "fjord:") {
    await initAppState();
    root.render(
      <StrictMode>
        <FjordPage page={window.location.hostname} />
      </StrictMode>,
    );
    return;
  }
  await migrateLocalStorage();
  await initAppState();
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

start();
