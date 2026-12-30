import "@fontsource-variable/archivo/wdth.css";
import "./style.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { startAmounts } from "./amounts.tsx";
import { App } from "./App.tsx";
import { start } from "./store.ts";

startAmounts();
void start();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
