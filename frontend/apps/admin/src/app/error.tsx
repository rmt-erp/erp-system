"use client"; // error.tsx MUST be a Client Component

import { useEffect } from "react";

interface ErrorPageProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function ErrorPage({ error, reset }: ErrorPageProps) {
  useEffect(() => {
    // Log to console + any attached error tracker
    console.error("[ERP] Segment error (error.tsx):", error);
  }, [error]);

  return (
    <div
      style={{
        minHeight: "60vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "system-ui, sans-serif",
        padding: "2rem",
      }}
    >
      <div style={{ maxWidth: 480, textAlign: "center" }}>
        <div style={{ fontSize: 40, marginBottom: "0.75rem" }}>🔄</div>
        <h2 style={{ fontSize: "1.25rem", fontWeight: 700, marginBottom: "0.5rem", color: "#0f172a" }}>
          Page failed to load
        </h2>
        <p style={{ color: "#64748b", marginBottom: "1.5rem", lineHeight: 1.6 }}>
          An error occurred while rendering this page. Try refreshing — if the
          problem persists, contact your system administrator.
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
              wordBreak: "break-word",
            }}
          >
            {error.message}
            {error.digest ? `\n\nDigest: ${error.digest}` : ""}
          </pre>
        )}

        <div style={{ display: "flex", gap: "0.75rem", justifyContent: "center", flexWrap: "wrap" }}>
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
            }}
          >
            Try again
          </button>
          <button
            onClick={() => (window.location.href = "/dashboard")}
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
            Go to dashboard
          </button>
        </div>
      </div>
    </div>
  );
}