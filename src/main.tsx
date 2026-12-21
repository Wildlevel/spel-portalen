import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { installCloudSave } from "./lib/cloudSave";
import Portal from "./Portal";

installCloudSave();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Portal />
  </StrictMode>,
);

// Gör Spelportalen installerbar som app (PWA). Endast i den byggda versionen.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => undefined);
  });
}
