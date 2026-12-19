import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./fjordranger/App.tsx";
import "@fontsource/pt-serif/400.css";
import "./index.css";

createRoot(document.getElementById("app")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
