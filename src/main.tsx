import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import { LocaleProvider } from "./i18n";
import "@milkdown/kit/prose/view/style/prosemirror.css";
import "@milkdown/kit/prose/tables/style/tables.css";
import "./styles.css";

const root = document.getElementById("root");

if (!root) {
  throw new Error("Root element #root was not found.");
}

document.documentElement.dataset.theme = "light";

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <LocaleProvider>
      <App />
    </LocaleProvider>
  </React.StrictMode>,
);
