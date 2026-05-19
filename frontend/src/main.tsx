import { createRoot } from "react-dom/client";
import React from "react";
import App from "./App.tsx";
import "./index.css";

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      const err = this.state.error as Error;
      return (
        <div style={{
          minHeight: "100vh", display: "flex", alignItems: "center",
          justifyContent: "center", background: "#0f172a", color: "#f8fafc",
          fontFamily: "monospace", padding: "2rem"
        }}>
          <div style={{ maxWidth: 600 }}>
            <h1 style={{ color: "#f87171", marginBottom: "1rem" }}>
              ⚠️ SafeWatch failed to start
            </h1>
            <pre style={{
              background: "#1e293b", padding: "1rem", borderRadius: 8,
              whiteSpace: "pre-wrap", wordBreak: "break-word",
              fontSize: "0.85rem", color: "#fbbf24"
            }}>
              {err.message}
            </pre>
            <p style={{ marginTop: "1rem", color: "#94a3b8", fontSize: "0.85rem" }}>
              Check the browser console for more details.
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);


createRoot(document.getElementById("root")!).render(<App />);
