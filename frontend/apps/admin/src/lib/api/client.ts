import axios from "axios";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api/v1";

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: { "Content-Type": "application/json" },
});

// Attach Bearer token from cookie on every request
apiClient.interceptors.request.use((config) => {
  if (typeof document !== "undefined") {
    const token = document.cookie.match(/(?:^|; )token=([^;]*)/)?.[1];
    if (token) {
      config.headers.Authorization = `Bearer ${decodeURIComponent(token)}`;
    }
  }
  return config;
});

// Unwrap the backend envelope: { success, statusCode, data, timestamp } → data
// Also normalise error messages
apiClient.interceptors.response.use(
  (res) => {
    // If the backend returned our standard envelope, unwrap it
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
  (error) => {
    const responseData = error.response?.data;
    // Backend error envelope: { success: false, message, statusCode }
    const message =
      responseData?.message ||
      error.message ||
      "Something went wrong";
    return Promise.reject(new Error(Array.isArray(message) ? message.join(", ") : message));
  },
);
