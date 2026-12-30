import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { start } from "./lib/start";
import "./index.css";

const root = document.getElementById("root");
if (root === null) throw new Error("Missing #root element");

void start();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
