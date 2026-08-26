import { apiClient } from "@/lib/api/client";
import { useAuthStore, AuthUser } from "@/store/auth.store";

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    avatarUrl: string | null;
    roles: string[];
  };
}

export type UserProfile = AuthUser;

export async function login(credentials: LoginCredentials): Promise<AuthResponse> {
  const { data } = await apiClient.post<AuthResponse>("/auth/login", credentials);
  return data;
}

export async function getProfile(): Promise<UserProfile> {
  const { data } = await apiClient.get<UserProfile>("/auth/profile");
  return data;
}

export async function refreshTokens(refreshToken: string): Promise<AuthResponse> {
  const { data } = await apiClient.post<AuthResponse>("/auth/refresh", {
    refreshToken,
  });
  return data;
}

/**
 * Called right after login succeeds.
 * 1. Stores access + refresh tokens in cookies
 * 2. Fetches /auth/profile to get full permissions list
 * 3. Hydrates the Zustand store (which also syncs to auth-store cookie for middleware)
 *
 * ✅ Returns a Promise — callers must await this before navigating
 */
export async function setAuthCookies(tokens: AuthResponse): Promise<void> {
  const maxAge = tokens.expiresIn;
  const refreshMaxAge = 7 * 24 * 60 * 60; // 7 days

  // Store raw tokens so apiClient interceptor can read them
  document.cookie = `token=${encodeURIComponent(tokens.accessToken)}; path=/; max-age=${maxAge}`;
  document.cookie = `refreshToken=${encodeURIComponent(tokens.refreshToken)}; path=/; max-age=${refreshMaxAge}`;

  // Fetch full profile (includes permissions array)
  // apiClient interceptor already has the token cookie set above
  try {
    const profile = await getProfile();
    useAuthStore.getState().setUser(profile);
  } catch {
    // Fallback: store basic user info without permissions list
    useAuthStore.getState().setUser({
      ...tokens.user,
      permissions: [],
    });
  }
  // After setUser, Zustand persist writes the auth-store cookie
  // Give the cookie write a tick to complete before the caller navigates
  await new Promise((r) => setTimeout(r, 50));
}

export async function forgotPassword(email: string): Promise<{ message: string }> {
  const { data } = await apiClient.post<{ message: string }>("/auth/forgot-password", {
    email,
  });
  return data;
}

export async function resetPassword(
  token: string,
  newPassword: string,
): Promise<{ message: string }> {
  const { data } = await apiClient.post<{ message: string }>("/auth/reset-password", {
    token,
    newPassword,
  });
  return data;
}

export function clearAuthCookies(): void {
  const expired = "expires=Thu, 01 Jan 1970 00:00:00 GMT";
  document.cookie = `token=; path=/; ${expired}`;
  document.cookie = `refreshToken=; path=/; ${expired}`;
  document.cookie = `auth-store=; path=/; ${expired}`;
  useAuthStore.getState().clearUser();
}

export function getTokenFromCookie(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(/(?:^|; )token=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : null;
}
