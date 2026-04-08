"use client";

import React from "react";

interface State {
  hasError: boolean;
  error: Error | null;
}

export class DashboardErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("[ERP] DashboardErrorBoundary caught:", error, info);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    const { error } = this.state;

    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-8">
        <div className="max-w-lg w-full bg-card border rounded-xl p-8 shadow-sm text-center space-y-4">
          <div className="text-4xl">⚠️</div>
          <h2 className="text-xl font-semibold text-foreground">
            Dashboard failed to load
          </h2>
          <p className="text-muted-foreground text-sm leading-relaxed">
            An error occurred in the dashboard. This is often caused by a
            recent deployment — reloading usually fixes it.
          </p>
          {process.env.NODE_ENV === "development" && error && (
            <pre className="text-left bg-destructive/10 text-destructive border border-destructive/20 rounded p-3 text-xs overflow-x-auto whitespace-pre-wrap break-words">
              {error.message}
              {"\n"}
              {error.stack}
            </pre>
          )}
          <div className="flex gap-3 justify-center flex-wrap pt-2">
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors"
            >
              Reload
            </button>
            <button
              onClick={() => {
                this.setState({ hasError: false, error: null });
              }}
              className="px-4 py-2 bg-muted text-muted-foreground rounded-lg text-sm font-medium hover:bg-muted/80 transition-colors border"
            >
              Try again
            </button>
            <button
              onClick={() => (window.location.href = "/login")}
              className="px-4 py-2 bg-muted text-muted-foreground rounded-lg text-sm font-medium hover:bg-muted/80 transition-colors border"
            >
              Back to login
            </button>
          </div>
        </div>
      </div>
    );
  }
}