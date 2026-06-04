"use client";

import React from "react";

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: React.ErrorInfo | null;
}

interface Props {
  children: React.ReactNode;
}

export class GlobalErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    this.setState({ errorInfo });

    console.error("[ERP] React render error caught by GlobalErrorBoundary:", error, errorInfo);
  }

  handleReload = () => {
    // Clear any stale reload guards so chunk-auto-reload can try again
    try {
      Object.keys(sessionStorage)
        .filter((k) => k.startsWith("erp_chunk_reload_"))
        .forEach((k) => sessionStorage.removeItem(k));
    } catch (_) {
      // sessionStorage blocked (private mode on some iOS) — ignore
    }
    window.location.reload();
  };

  handleClearAndReload = () => {
    try {
      // Clear auth cookies so a fresh login is attempted
      const expired = "expires=Thu, 01 Jan 1970 00:00:00 GMT";
      document.cookie = `token=; path=/; ${expired}`;
      document.cookie = `refreshToken=; path=/; ${expired}`;
      document.cookie = `auth-store=; path=/; ${expired}`;
      sessionStorage.clear();
    } catch (_) {
      // ignore
    }
    window.location.href = "/login";
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    const { error } = this.state;
    const isDev = process.env.NODE_ENV === "development";

    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#f8fafc",
          fontFamily: "system-ui, sans-serif",
          padding: "2rem",
        }}
      >
        <div
          style={{
            maxWidth: 540,
            width: "100%",
            backgroundColor: "#fff",
            border: "1px solid #e2e8f0",
            borderRadius: 12,
            padding: "2.5rem",
            boxShadow: "0 4px 24px rgba(0,0,0,0.07)",
            textAlign: "center",
          }}
        >
          {/* Icon */}
          <div style={{ fontSize: 48, marginBottom: "1rem" }}>⚠️</div>

          <h1
            style={{
              fontSize: "1.5rem",
              fontWeight: 700,
              color: "#0f172a",
              marginBottom: "0.5rem",
            }}
          >
            Something went wrong
          </h1>

          <p style={{ color: "#64748b", marginBottom: "1.5rem", lineHeight: 1.6 }}>
            The application encountered an unexpected error. This is usually
            caused by a stale cached build after a deployment. Please try
            reloading — it fixes the issue in most cases.
          </p>

          {/* Dev-mode stack trace */}
          {isDev && error && (
            <pre
              style={{
                textAlign: "left",
                background: "#fef2f2",
                border: "1px solid #fecaca",
                borderRadius: 6,
                padding: "1rem",
                fontSize: "0.75rem",
                color: "#991b1b",
                overflowX: "auto",
                marginBottom: "1.5rem",
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
              }}
            >
              {error.message}
              {"\n\n"}
              {error.stack}
            </pre>
          )}

          {/* Actions */}
          <div style={{ display: "flex", gap: "0.75rem", justifyContent: "center", flexWrap: "wrap" }}>
            <button
              onClick={this.handleReload}
              style={{
                padding: "0.625rem 1.5rem",
                borderRadius: 8,
                background: "#2563eb",
                color: "#fff",
                border: "none",
                fontWeight: 600,
                cursor: "pointer",
                fontSize: "0.875rem",
              }}
            >
              Reload page
            </button>
            <button
              onClick={this.handleClearAndReload}
              style={{
                padding: "0.625rem 1.5rem",
                borderRadius: 8,
                background: "#f1f5f9",
                color: "#334155",
                border: "1px solid #e2e8f0",
                fontWeight: 600,
                cursor: "pointer",
                fontSize: "0.875rem",
              }}
            >
              Clear session &amp; login again
            </button>
          </div>

          <p style={{ marginTop: "1.5rem", fontSize: "0.75rem", color: "#94a3b8" }}>
            Error reference:{" "}
            <code style={{ fontFamily: "monospace" }}>
              {error?.message?.slice(0, 80) || "unknown"}
            </code>
          </p>
        </div>
      </div>
    );
  }
}