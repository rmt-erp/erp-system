import axios, { AxiosError, AxiosRequestConfig } from "axios";
import { toast } from "@/hooks/use-toast";

const RAW_API_URL = process.env.NEXT_PUBLIC_API_URL;

if (!RAW_API_URL || RAW_API_URL === "undefined") {
  console.error(
    "[ERP] CRITICAL: NEXT_PUBLIC_API_URL is not set.\n" +
      "API calls will fall back to localhost:3001 and WILL fail in production.\n" +
      "Add NEXT_PUBLIC_API_URL=https://your-api.example.com/api/v1 to your " +
      "production environment variables and rebuild.",
  );
}

const API_BASE_URL = RAW_API_URL || "http://localhost:3001/api/v1";

// ── Axios instance ────────────────────────────────────────────────────────────
export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: { "Content-Type": "application/json" },
  // 30-second timeout prevents the app from hanging indefinitely on a
  // slow or unreachable backend (which can look like a blank page)
  timeout: 30_000,
});

// ── Request interceptor ───────────────────────────────────────────────────────
apiClient.interceptors.request.use((config) => {
  // Attach Bearer token (client-side only — document is undefined on server)
  if (typeof document !== "undefined") {
    const token = document.cookie.match(/(?:^|; )token=([^;]*)/)?.[1];
    if (token) {
      config.headers.Authorization = `Bearer ${decodeURIComponent(token)}`;
    }
  }

  if (process.env.NODE_ENV === "development") {
    console.debug(`[ERP API →] ${config.method?.toUpperCase()} ${config.baseURL}${config.url}`);
  }

  return config;
});

// ── Response interceptor ──────────────────────────────────────────────────────
apiClient.interceptors.response.use(
  (res) => {
    // Unwrap the backend envelope: { success, statusCode, data, timestamp } → data
    if (
      res.data &&
      typeof res.data === "object" &&
      "success" in res.data &&
      "data" in res.data
    ) {
      res.data = res.data.data;
    }
    return res;
  },
  async (error: AxiosError) => {
    // Canceled requests (AbortController.abort() — e.g. a debounced
    // grammar-check or autocomplete call being superseded by a newer one,
    // or a component unmounting mid-request) are expected and already
    // handled by the calling code checking `signal.aborted`. They have no
    // `error.response`, so without this check they'd hit the generic
    // logger below AND get misclassified as "backend unreachable" —
    // console noise on every keystroke pause, and worse, something that'd
    // drown out a genuine outage. Reject with axios's own cancellation
    // error so callers can still tell the difference via axios.isCancel().
    if (axios.isCancel(error) || error.code === "ERR_CANCELED") {
      return Promise.reject(error);
    }

    const responseData = error.response?.data as any;
    const status = error.response?.status;

    // Structured error log — picked up by Sentry breadcrumbs, Datadog, etc.
    console.error("[ERP API ✗]", {
      url: error.config?.url,
      method: error.config?.method,
      status,
      message: responseData?.message || error.message,
      code: error.code,
    });

    // ── 403: authenticated but missing the required permission ───────────────
    // The backend's PermissionsGuard throws ForbiddenException with a message
    // like "Missing required permission: bookings.edit". Surface this as a
    // toast instead of leaving the user staring at a failed request with no
    // feedback — most actions that could trigger this are already hidden by
    // <Can>/usePermission on the frontend, but this covers direct API calls,
    // stale UI state, and permissions that changed since the page loaded.
    if (status === 403 && typeof window !== "undefined") {
      toast({
        title: "Permission required",
        description:
          responseData?.message && typeof responseData.message === "string"
            ? responseData.message.replace(/^Missing required permission: ?/i, "You don't have permission to do that. Required: ")
            : "You don't have permission to perform this action.",
        variant: "destructive",
      });
    }

    // ── 401: token expired → clear cookies and redirect to login ─────────────
    if (status === 401 && typeof window !== "undefined") {
      const expired = "expires=Thu, 01 Jan 1970 00:00:00 GMT";
      document.cookie = `token=; path=/; ${expired}`;
      document.cookie = `refreshToken=; path=/; ${expired}`;
      document.cookie = `auth-store=; path=/; ${expired}`;
      // Use location.href (not router.push) so the full page reloads and
      // the middleware re-evaluates cookies cleanly.
      if (!window.location.pathname.startsWith("/login")) {
        window.location.href = `/login?callbackUrl=${encodeURIComponent(window.location.pathname)}`;
      }
    }

    // ── Network error / timeout: surface a clear message ──────────────────────
    if (!error.response) {
      console.error(
        "[ERP API ✗] Network error — backend unreachable. " +
          "Check NEXT_PUBLIC_API_URL and that the backend is running.",
        error.message,
      );
    }

    // Normalise error message for callers
    const message =
      responseData?.message ||
      error.message ||
      "Something went wrong";

    // Keep `response` / `code`: callers read the status and the server's message from them.
    return Promise.reject(
      Object.assign(new Error(Array.isArray(message) ? message.join(", ") : message), {
        response: error.response,
        code: error.code,
      }),
    );
  },
);