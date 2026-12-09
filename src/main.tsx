import React from "react";
import ReactDOM from "react-dom/client";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import App from "./App";
import ErrorBoundary from "./components/ErrorBoundary";
import { queryClient, persistOptions } from "./lib/queryClient";
// Fonts are bundled with the app (no Google Fonts call), so text looks
// right offline and on the first visit.
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/plus-jakarta-sans/800.css";
import "./index.css";
import { registerServiceWorker } from "./lib/push";
import { watchForNewVersion } from "./lib/newVersion";
import { initMonitoring } from "./lib/monitoring";

// Error reports, only if switched on (VITE_SENTRY_DSN). See docs/monitoring.md.
initMonitoring();

// An open tab that missed an update reloads itself instead of crashing.
watchForNewVersion();

// Shows notifications from Growell in the notification bar (see public/sw.js).
registerServiceWorker();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </PersistQueryClientProvider>
  </React.StrictMode>,
);
