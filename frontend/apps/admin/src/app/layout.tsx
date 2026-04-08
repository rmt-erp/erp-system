import type { Metadata } from "next";
import { Inter } from "next/font/google";
import Script from "next/script";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { QueryProvider } from "@/components/providers/query-provider";
import { Toaster } from "@/components/ui/toaster";
import { GlobalErrorBoundary } from "@/components/error/GlobalErrorBoundary";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "Travel ERP - Admin Dashboard",
  description: "Travel & Tour ERP Administration Dashboard",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <Script
          id="erp-error-handler"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `
              (function () {
                var _errs = [];
                window.__ERP_ERRORS__ = _errs;

                window.onerror = function (msg, src, line, col, err) {
                  _errs.push({ type: 'onerror', msg: msg, src: src, line: line, col: col, stack: err && err.stack });
                  console.error('[ERP] window.onerror', msg, src, line, col, err);
                  return false;
                };

                window.addEventListener('unhandledrejection', function (e) {
                  _errs.push({ type: 'unhandledrejection', reason: String(e.reason) });
                  console.error('[ERP] Unhandled rejection', e.reason);
                });

                window.addEventListener('error', function (e) {
                  if (e.target && (e.target.tagName === 'SCRIPT' || e.target.tagName === 'LINK')) {
                    var src = e.target.src || e.target.href || 'unknown';
                    console.error('[ERP] Asset load failure:', src);
                    _errs.push({ type: 'asset', src: src });

                    var key = 'erp_chunk_reload_' + src;
                    if (!sessionStorage.getItem(key)) {
                      sessionStorage.setItem(key, '1');
                      console.warn('[ERP] Stale chunk detected — reloading once:', src);
                      window.location.reload();
                    }
                  }
                }, true);
              })();
            `,
          }}
        />
      </head>

      <body className={inter.className}>
        <GlobalErrorBoundary>
          <ThemeProvider
            attribute="class"
            defaultTheme="light"
            enableSystem
            disableTransitionOnChange
          >
            <QueryProvider>
              {children}
              <Toaster />
            </QueryProvider>
          </ThemeProvider>
        </GlobalErrorBoundary>
      </body>
    </html>
  );
}