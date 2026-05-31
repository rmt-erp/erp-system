"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Keep data fresh for 1 minute before marking stale
        staleTime: 60 * 1000,
        // Do NOT refetch when user switches tabs — avoids jarring re-renders
        refetchOnWindowFocus: false,
        // Retry once on failure (not 3×) so errors surface quickly
        retry: 1,
        retryDelay: 1000,
      },
      mutations: {
        // Surface mutation errors immediately
        retry: 0,
      },
    },
  });
}

// Module-level reference is intentionally undefined — prevents the client
// from being shared across server renders (which would cause stale data leaks).
let browserQueryClient: QueryClient | undefined;

function getQueryClient() {
  if (typeof window === "undefined") {
    // Server: always create a new client (no singleton on server)
    return makeQueryClient();
  }
  // Browser: reuse the same client across renders so the cache persists
  if (!browserQueryClient) browserQueryClient = makeQueryClient();
  return browserQueryClient;
}

export function QueryProvider({ children }: { children: React.ReactNode }) {
  // useState with a factory function ensures this runs once per component
  // mount and never on the server.
  const [queryClient] = useState(getQueryClient);

  return (
    <QueryClientProvider client={queryClient}>
      {children}
    </QueryClientProvider>
  );
}