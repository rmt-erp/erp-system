"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    // global-error.tsx must include <html> and <body> — it replaces the entire
    // root layout when active.
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#f8fafc",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <div style={{ maxWidth: 480, textAlign: "center", padding: "2rem" }}>
          <div style={{ fontSize: 48, marginBottom: "1rem" }}>💥</div>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 700, color: "#0f172a" }}>
            Critical application error
          </h1>
          <p style={{ color: "#64748b", margin: "1rem 0 1.5rem", lineHeight: 1.6 }}>
            The application failed to initialize. This can happen after a new
            deployment while old cached assets are still being served. Reloading
            usually fixes it.
          </p>
          {process.env.NODE_ENV === "development" && (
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
              }}
            >
              {error?.message}
            </pre>
          )}
          <button
            onClick={reset}
            style={{
              padding: "0.625rem 1.5rem",
              borderRadius: 8,
              background: "#2563eb",
              color: "#fff",
              border: "none",
              fontWeight: 600,
              cursor: "pointer",
              marginRight: "0.75rem",
            }}
          >
            Try again
          </button>
          <button
            onClick={() => (window.location.href = "/login")}
            style={{
              padding: "0.625rem 1.5rem",
              borderRadius: 8,
              background: "#f1f5f9",
              color: "#334155",
              border: "1px solid #e2e8f0",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Go to login
          </button>
        </div>
      </body>
    </html>
  );
}